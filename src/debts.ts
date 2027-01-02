// What he owes and what others owe him (docs/specs/debts.md, ADR-0025). Here only what moved no money is saved; what is left
// of everything is calculated by web/rules/debts.js.

import { cardDebtsOf, debtsOf } from "../web/rules/debts.js";
import { auditIfChanged } from "./core/audit";
import { CENTS_MAX, isDay, listExpenses } from "./expenses";
import { cards } from "./lists";
import { listPayments } from "./payments";
import { listPeople, PERSON_RULE, personName, personNamed } from "./people";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import { today } from "./today";
import type { Session } from "./users";

const DETAIL_MAX = 200;

interface Data {
  side: "his" | "theirs";
  detail: string | null;
  /** Where it will count when he pays it; null is Deuda (DEBT-04). */
  categoryId: string | null;
  amount: { cents: number; currency: "ARS" | "USD" };
  date: string;
  dueOn: string | null;
}

export interface Debt extends Data {
  id: string;
  personId: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  discardedAt: string | null;
}

interface Row {
  id: string;
  person_id: string;
  side: Data["side"];
  detail: string | null;
  category_id: string | null;
  amount_cents: number;
  currency: "ARS" | "USD";
  owed_on: string;
  due_on: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  discarded_at: string | null;
}

type Input = Record<string, unknown>;

const fromRow = (row: Row): Debt => ({
  id: row.id,
  personId: row.person_id,
  side: row.side,
  detail: row.detail,
  categoryId: row.category_id,
  amount: { cents: row.amount_cents, currency: row.currency },
  date: row.owed_on,
  dueOn: row.due_on,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  version: row.version,
  discardedAt: row.discarded_at,
});

const toColumns = (debt: Debt) => ({
  person_id: debt.personId,
  side: debt.side,
  detail: debt.detail,
  category_id: debt.categoryId,
  amount_cents: debt.amount.cents,
  currency: debt.amount.currency,
  owed_on: debt.date,
  due_on: debt.dueOn,
  updated_at: debt.updatedAt,
  discarded_at: debt.discardedAt,
});

/** The ones that count, oldest first. */
export async function listDebts({ db, userId }: Session): Promise<Debt[]> {
  const { results } = await db.prepare("SELECT * FROM debts WHERE user_id = ? AND discarded_at IS NULL ORDER BY owed_on, created_at, id").bind(userId).all<Row>();
  return results.map(fromRow);
}

/** What he recorded, and everything that is owed with what is left of each thing (DEBT-01, DEBT-02, DEBT-07). */
export async function whatIsOwed(session: Session) {
  const [debts, expenses, payments, itsCards] = await Promise.all([listDebts(session), listExpenses(session, { withSomebody: true }), listPayments(session), cards.list(session)]);
  const { items } = debtsOf({ expenses: expenses.reverse(), debts });
  return { debts, items: [...items, ...cardDebtsOf(payments, itsCards, today())] };
}

async function find({ db, userId }: Session, id: string): Promise<Debt | null> {
  const row = await db.prepare("SELECT * FROM debts WHERE id = ? AND user_id = ?").bind(id, userId).first<Row>();
  return row ? fromRow(row) : null;
}

export async function createDebt(session: Session, input: Input): Promise<Result<Debt>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  const read = await readData(session, input, null);
  if (!read.ok) return read;

  const now = new Date().toISOString();
  const debt: Debt = { id, ...read.value, createdAt: now, updatedAt: now, version: 1, discardedAt: null };
  const row = { id, user_id: userId, created_at: now, ...toColumns(debt) };
  const columns = Object.keys(row);
  const [insert] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO debts (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "debts", entityId: id, before: null, after: debt }),
  ]);
  if (insert?.meta.changes === 1) return { ok: true, value: debt, created: true };
  const same = await find(session, id);
  if (!same) return invalid("id is already in use");
  // If he changed it later, it is still the same request arriving again.
  return same.version > 1 || JSON.stringify(dataOf(same)) === JSON.stringify(dataOf(debt)) ? { ok: true, value: same } : conflict(same);
}

const dataOf = ({ createdAt: _, updatedAt: __, ...rest }: Debt) => rest;

const CHANGEABLE = ["person", "personId", "side", "detail", "categoryId", "amount", "date", "dueOn", "discarded"];

/** Changes what is sent and leaves the rest; `discarded` discards or brings back. */
export async function updateDebt(session: Session, id: string, input: Input): Promise<Result<Debt>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (input.discarded !== undefined && typeof input.discarded !== "boolean") return invalid("discarded must be true or false");
  if (!CHANGEABLE.some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await find(session, id);
  if (!before) return notFound;
  if (before.version !== input.version) return conflict(before);
  const read = await readData(session, input, before);
  if (!read.ok) return read;

  const now = new Date().toISOString();
  const discardedAt = input.discarded === undefined ? before.discardedAt : input.discarded ? (before.discardedAt ?? now) : null;
  const after: Debt = { ...before, ...read.value, updatedAt: now, version: before.version + 1, discardedAt };
  const columns = toColumns(after);
  const [update] = await db.batch([
    db
      .prepare(`UPDATE debts SET ${Object.keys(columns).map((column) => `${column} = ?`).join(", ")}, version = version + 1 WHERE id = ? AND user_id = ? AND version = ?`)
      .bind(...Object.values(columns), id, userId, before.version),
    auditIfChanged(db, {
      ...{ userId, changedAt: now, actor, entity: "debts", entityId: id, before, after },
      operation: after.discardedAt && !before.discardedAt ? "delete" : "update",
    }),
  ]);
  if (update?.meta.changes === 1) return { ok: true, value: after };
  const current = await find(session, id);
  return current ? conflict(current) : notFound;
}

/** `base` with what was sent on top, or what is wrong with it. A debt that is refused adds nobody. */
async function readData(session: Session, input: Input, base: Debt | null): Promise<{ ok: true; value: Data & { personId: string } } | ReturnType<typeof invalid>> {
  const { db, userId } = session;
  const pick = (key: keyof Data): unknown => (input[key] === undefined ? (base?.[key] ?? null) : input[key]);

  const side = pick("side");
  if (side !== "his" && side !== "theirs") return invalid("side must be his or theirs");
  const detail = pick("detail");
  if (detail !== null && (typeof detail !== "string" || detail.trim().length > DETAIL_MAX)) return invalid(`detail must be a text of up to ${DETAIL_MAX} characters`);
  const { cents, currency } = (pick("amount") ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(cents) || (cents as number) <= 0 || (cents as number) > CENTS_MAX || (currency !== "ARS" && currency !== "USD")) {
    return invalid("amount must have cents (an integer, more than 0) and currency (ARS or USD)");
  }
  const date = pick("date");
  if (!isDay(date)) return invalid("date must be a real day, like 2027-01-15");
  const dueOn = pick("dueOn");
  if (dueOn !== null && (!isDay(dueOn) || dueOn < date)) return invalid("dueOn must be null or a real day that is not before date");

  const categoryId = pick("categoryId");
  const category =
    typeof categoryId === "string"
      ? await db.prepare("SELECT id, role FROM categories WHERE id = ? AND user_id = ?").bind(categoryId, userId).first<{ id: string; role: string | null }>()
      : null;
  if (categoryId !== null && !category) return invalid("that category does not exist");
  const counts = category && category.role !== "debt" ? category.id : null;
  if (counts && side === "theirs") return invalid("only what he owes has a category");

  const person = await personFrom(session, input, base);
  if (typeof person !== "string") return person;
  const amount = { cents: cents as number, currency } as Data["amount"];
  return { ok: true, value: { personId: person, side, detail: detail?.trim() || null, categoryId: counts, amount, date, dueOn } };
}

async function personFrom(session: Session, { person, personId }: Input, base: Debt | null): Promise<string | ReturnType<typeof invalid>> {
  if (person === undefined && personId === undefined && base) return base.personId;
  if (personId !== undefined) return (await listPeople(session)).find(({ id }) => id === personId)?.id ?? invalid("that person does not exist");
  const name = personName(person);
  return name ? (await personNamed(session, name)).id : invalid(PERSON_RULE);
}
