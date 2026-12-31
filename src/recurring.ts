// What repeats every month, on a card or not (docs/specs/credit.md, ADR-0024). When each one is due comes from
// web/rules/credit.js.

import { auditIfChanged } from "./core/audit";
import { CENTS_MAX, isMonth } from "./expenses";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import type { Session } from "./users";

const DETAIL_MAX = 200;

interface Amount {
  from: string;
  cents: number;
}

export interface Recurring {
  id: string;
  detail: string;
  categoryId: string;
  payment: { method: "account" | "cash" } | { method: "card"; cardId: string };
  currency: "ARS" | "USD";
  /** When it is due, if it does not go on a card; null without a date. */
  day: number | null;
  fromMonth: string;
  /** The last one, if he stopped it. */
  untilMonth: string | null;
  /** Oldest first. */
  amounts: Amount[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

interface Row {
  id: string;
  detail: string;
  category_id: string;
  payment_method: "account" | "cash" | "card";
  card_id: string | null;
  currency: Recurring["currency"];
  due_day: number | null;
  from_month: string;
  until_month: string | null;
  amounts: string;
  created_at: string;
  updated_at: string;
  version: number;
}

type Input = Record<string, unknown>;

const SELECT = `SELECT r.*, (
    SELECT json_group_array(json_object('from', a.from_month, 'cents', a.cents))
    FROM (SELECT * FROM recurring_amounts WHERE recurring_id = r.id ORDER BY from_month) a
  ) AS amounts FROM recurring r`;

const fromRow = (row: Row): Recurring => ({
  id: row.id,
  detail: row.detail,
  categoryId: row.category_id,
  payment: row.payment_method === "card" ? { method: "card", cardId: row.card_id! } : { method: row.payment_method },
  currency: row.currency,
  day: row.due_day,
  fromMonth: row.from_month,
  untilMonth: row.until_month,
  amounts: JSON.parse(row.amounts) as Amount[],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  version: row.version,
});

/** All of them, the ones he stopped too: their months keep them. */
export async function listRecurring({ db, userId }: Session): Promise<Recurring[]> {
  const { results } = await db.prepare(`${SELECT} WHERE r.user_id = ? ORDER BY r.detail COLLATE NOCASE, r.id`).bind(userId).all<Row>();
  return results.map(fromRow);
}

async function find({ db, userId }: Session, id: string): Promise<Recurring | null> {
  const row = await db.prepare(`${SELECT} WHERE r.id = ? AND r.user_id = ?`).bind(id, userId).first<Row>();
  return row ? fromRow(row) : null;
}

export async function createRecurring(session: Session, input: Input): Promise<Result<Recurring>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  const { fromMonth, currency, cents } = input;
  if (!isMonth(fromMonth)) return invalid("fromMonth must be like 2027-01");
  if (currency !== "ARS" && currency !== "USD") return invalid("currency must be ARS or USD");
  if (!isCents(cents)) return invalid("cents must be an integer, more than 0");
  const payment = await paymentFrom(session, input.payment);
  if (!payment) return invalid("payment must be account, cash or one of his cards");
  const data = await readData(session, input, { detail: "", categoryId: "", day: null }, payment);
  if (!data.ok) return data;

  const now = new Date().toISOString();
  const one: Recurring = {
    id,
    detail: data.value.detail,
    categoryId: data.value.categoryId,
    payment,
    currency,
    day: data.value.day,
    fromMonth,
    untilMonth: null,
    amounts: [{ from: fromMonth, cents }],
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
  const [insert] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO recurring (id, user_id, detail, category_id, payment_method, card_id, currency, due_day, from_month, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, userId, one.detail, one.categoryId, payment.method, payment.method === "card" ? payment.cardId : null, currency, one.day, fromMonth, now, now),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "recurring", entityId: id, before: null, after: one }),
    saveAmount(session, one),
  ]);
  if (insert?.meta.changes === 1) return { ok: true, value: one, created: true };
  const same = await find(session, id);
  if (!same) return invalid("id is already in use");
  // If he changed it later, it is still the same request arriving again.
  return same.version > 1 || JSON.stringify(withoutTimes(same)) === JSON.stringify(withoutTimes(one)) ? { ok: true, value: same } : conflict(same);
}

const withoutTimes = ({ createdAt: _, updatedAt: __, ...rest }: Recurring) => rest;

/** Changes what is sent and leaves the rest; how it is paid does not change. */
export async function updateRecurring(session: Session, id: string, input: Input): Promise<Result<Recurring>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (!["detail", "categoryId", "day", "amount", "untilMonth"].some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await find(session, id);
  if (!before) return notFound;
  if (before.version !== input.version) return conflict(before);
  const { untilMonth = before.untilMonth } = input;
  if (untilMonth !== null && !isMonth(untilMonth)) return invalid("untilMonth must be null or like 2027-01");
  const amounts = amountsFrom(input.amount, before);
  if (!amounts) return invalid("amount must have cents and from, a month that is not before its last change");
  const data = await readData(session, input, before, before.payment);
  if (!data.ok) return data;

  const now = new Date().toISOString();
  const after: Recurring = { ...before, ...data.value, untilMonth, amounts, updatedAt: now, version: before.version + 1 };
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE recurring SET detail = ?, category_id = ?, due_day = ?, until_month = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND user_id = ? AND version = ?`,
      )
      .bind(after.detail, after.categoryId, after.day, after.untilMonth, now, id, userId, before.version),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "update", entity: "recurring", entityId: id, before, after }),
    ...(input.amount === undefined ? [] : [saveAmount(session, after)]),
  ]);
  if (update?.meta.changes === 1) return { ok: true, value: after };
  const current = await find(session, id);
  return current ? conflict(current) : notFound;
}

/** The last amount is the only one that can have changed. Only if its expense was saved with that version. */
function saveAmount({ db, userId }: Session, { id, amounts, version, updatedAt }: Recurring): D1PreparedStatement {
  const last = amounts.at(-1)!;
  return db
    .prepare(
      `INSERT INTO recurring_amounts (recurring_id, from_month, user_id, cents, updated_at)
       SELECT id, ?, user_id, ?, updated_at FROM recurring WHERE id = ? AND user_id = ? AND version = ? AND updated_at = ?
       ON CONFLICT (recurring_id, from_month) DO UPDATE SET cents = excluded.cents, updated_at = excluded.updated_at`,
    )
    .bind(last.from, last.cents, id, userId, version, updatedAt);
}

// ---------- checking what arrives ----------

const isCents = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0 && (value as number) <= CENTS_MAX;

function amountsFrom(value: unknown, { amounts }: Recurring): Amount[] | null {
  if (value === undefined) return amounts;
  const { from, cents } = (value ?? {}) as Record<string, unknown>;
  if (!isMonth(from) || !isCents(cents) || from < amounts.at(-1)!.from) return null;
  return [...amounts.filter((one) => one.from !== from), { from, cents }];
}

/** Another person's card is the same as one that does not exist (ADR-0019). */
async function paymentFrom({ db, userId }: Session, value: unknown): Promise<Recurring["payment"] | null> {
  const { method, cardId } = (value ?? {}) as Record<string, unknown>;
  if (method === "account" || method === "cash") return { method };
  if (method !== "card" || typeof cardId !== "string") return null;
  const card = await db.prepare("SELECT id FROM cards WHERE id = ? AND user_id = ?").bind(cardId, userId).first<{ id: string }>();
  return card && { method, cardId: card.id };
}

type Data = Pick<Recurring, "detail" | "categoryId" | "day">;

/** `base` with what was sent on top, or what is wrong with it. */
async function readData({ db, userId }: Session, input: Input, base: Data, payment: Recurring["payment"]): Promise<{ ok: true; value: Data } | ReturnType<typeof invalid>> {
  const { detail = base.detail, categoryId = base.categoryId, day = base.day } = input;
  if (typeof detail !== "string" || !detail.trim() || detail.trim().length > DETAIL_MAX) return invalid(`detail must have between 1 and ${DETAIL_MAX} characters`);
  if (day !== null && (!Number.isInteger(day) || (day as number) < 1 || (day as number) > 31)) return invalid("day must be null or between 1 and 31");
  if (day !== null && payment.method === "card") return invalid("on a card it is due with the statement");
  const category = typeof categoryId === "string" ? await db.prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?").bind(categoryId, userId).first<{ id: string }>() : null;
  if (!category) return invalid("that category does not exist");
  return { ok: true, value: { detail: detail.trim(), categoryId: category.id, day: day as number | null } };
}
