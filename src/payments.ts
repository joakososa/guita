// What he has to pay, calculated by web/rules/credit.js, and the payments he marks as made (docs/specs/credit.md,
// ADR-0024).

import { addMonths, paymentsOf } from "../web/rules/credit.js";
import { withParts } from "../web/rules/debts.js";
import { auditIfChanged } from "./core/audit";
import { movementsOf, type Movements } from "./debts";
import { savedRate } from "./dollar";
import { CENTS_MAX, isDay, isMonth, listExpenses } from "./expenses";
import { cards, debtCategoryOf } from "./lists";
import { listRecurring } from "./recurring";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import { today } from "./today";
import type { Session } from "./users";

/** How far what repeats is calculated. */
const MONTHS_AHEAD = 12;

export type Payment = ReturnType<typeof paymentsOf>[number];

interface Mark {
  id: string;
  cardId: string | null;
  recurringId: string | null;
  month: string;
  currency: "ARS" | "USD";
  paidOn: string;
  /** What it cost, if it was not what the app says. */
  pesosCents: number | null;
  version: number;
  discardedAt: string | null;
}

interface Row {
  id: string;
  card_id: string | null;
  recurring_id: string | null;
  month: string;
  currency: Mark["currency"];
  paid_on: string;
  pesos_cents: number | null;
  version: number;
  discarded_at: string | null;
}

interface Charges {
  cardId: string;
  month: string;
  cents: number;
}

type Input = Record<string, unknown>;

const fromRow = (row: Row): Mark => ({
  id: row.id,
  cardId: row.card_id,
  recurringId: row.recurring_id,
  month: row.month,
  currency: row.currency,
  paidOn: row.paid_on,
  pesosCents: row.pesos_cents,
  version: row.version,
  discardedAt: row.discarded_at,
});

/** Everything he has to pay or already paid, by due date. */
export async function listPayments(session: Session, given?: Movements): Promise<Payment[]> {
  const { db, userId } = session;
  const [itsCards, expenses, recurring, charges, marks, rate, { items, chunks }, debtCategoryId] = await Promise.all([
    cards.list(session),
    listExpenses(session, { method: "card" }),
    listRecurring(session),
    db.prepare("SELECT card_id AS cardId, month, cents FROM statement_charges WHERE user_id = ?").bind(userId).all<Charges>(),
    db.prepare("SELECT * FROM payments WHERE user_id = ? AND discarded_at IS NULL").bind(userId).all<Row>(),
    savedRate(db),
    given ?? movementsOf(session),
    debtCategoryOf(session),
  ]);
  return paymentsOf({
    cards: itsCards,
    expenses: expenses.reverse().map((one) => (one.shares.length ? withParts([one], chunks, debtCategoryId)[0]! : one)),
    recurring,
    charges: charges.results,
    marks: marks.results.map(fromRow),
    until: addMonths(today().slice(0, 7), MONTHS_AHEAD),
    rate,
    // What he owes with a date; what others owe him is not a payment of his (DEBT-05).
    owed: items.flatMap(({ side, dueOn, leftCents, categoryId, ...item }) => (side === "his" && dueOn && leftCents ? [{ ...item, dueOn, leftCents, categoryId: categoryId ?? debtCategoryId }] : [])),
  });
}

async function find({ db, userId }: Session, id: string): Promise<Mark | null> {
  const row = await db.prepare("SELECT * FROM payments WHERE id = ? AND user_id = ?").bind(id, userId).first<Row>();
  return row ? fromRow(row) : null;
}

/** The mark that counts of the same payment: there is one at most. */
async function sameOf({ db, userId }: Session, { cardId, recurringId, month, currency }: Mark): Promise<Mark | null> {
  const row = await db
    .prepare("SELECT * FROM payments WHERE user_id = ? AND card_id IS ? AND recurring_id IS ? AND month = ? AND currency = ? AND discarded_at IS NULL")
    .bind(userId, cardId, recurringId, month, currency)
    .first<Row>();
  return row ? fromRow(row) : null;
}

export async function markPayment(session: Session, input: Input): Promise<Result<Mark>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  const { cardId = null, recurringId = null, month, currency } = input;
  const data = readData(input, { paidOn: "", pesosCents: null });
  if (!data.ok) return data;
  const sent = await find(session, id);
  if (sent) return { ok: true, value: sent };
  // What does not exist, or is of somebody else, is not among his payments (ADR-0019).
  const payment = (await listPayments(session)).find((one) => one.cardId === cardId && one.recurringId === recurringId && one.month === month && one.currency === currency);
  if (!payment) return invalid("there is nothing to pay there");

  const mark: Mark = { id, cardId: payment.cardId, recurringId: payment.recurringId, month: payment.month, currency: payment.currency, ...data.value, version: 1, discardedAt: null };
  const now = new Date().toISOString();
  const [insert] = await db.batch([
    // OR IGNORE: the unique indexes leave out a second mark of the same payment.
    db
      .prepare(
        `INSERT OR IGNORE INTO payments (id, user_id, card_id, recurring_id, month, currency, paid_on, pesos_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, userId, mark.cardId, mark.recurringId, mark.month, mark.currency, mark.paidOn, mark.pesosCents, now, now),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "payments", entityId: id, before: null, after: mark }),
  ]);
  if (insert?.meta.changes === 1) return { ok: true, value: mark, created: true };
  const same = await sameOf(session, mark);
  return same ? conflict(same) : invalid("id is already in use");
}

/** Corrects it, undoes it or brings it back. */
export async function updatePayment(session: Session, id: string, input: Input): Promise<Result<Mark>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (input.discarded !== undefined && typeof input.discarded !== "boolean") return invalid("discarded must be true or false");
  if (!["paidOn", "pesosCents", "discarded"].some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await find(session, id);
  if (!before) return notFound;
  if (before.version !== input.version) return conflict(before);
  const data = readData(input, before);
  if (!data.ok) return data;

  const now = new Date().toISOString();
  const discardedAt = input.discarded === undefined ? before.discardedAt : input.discarded ? (before.discardedAt ?? now) : null;
  const after: Mark = { ...before, ...data.value, version: before.version + 1, discardedAt };
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE OR IGNORE payments SET paid_on = ?, pesos_cents = ?, discarded_at = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND user_id = ? AND version = ?`,
      )
      .bind(after.paidOn, after.pesosCents, after.discardedAt, now, id, userId, before.version),
    auditIfChanged(db, {
      ...{ userId, changedAt: now, actor, entity: "payments", entityId: id, before, after },
      operation: after.discardedAt && !before.discardedAt ? "delete" : "update",
    }),
  ]);
  if (update?.meta.changes === 1) return { ok: true, value: after };
  const current = (await sameOf(session, before)) ?? (await find(session, id));
  return current ? conflict(current) : notFound;
}

function readData(input: Input, base: Pick<Mark, "paidOn" | "pesosCents">): { ok: true; value: Pick<Mark, "paidOn" | "pesosCents"> } | ReturnType<typeof invalid> {
  const { paidOn = base.paidOn, pesosCents = base.pesosCents } = input;
  if (!isDay(paidOn)) return invalid("paidOn must be a real day, like 2027-02-05");
  if (pesosCents !== null && !(isCents(pesosCents) && pesosCents > 0)) return invalid("pesosCents must be null or an integer, more than 0");
  return { ok: true, value: { paidOn, pesosCents } };
}

const isCents = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= CENTS_MAX;

/** The taxes and charges of a statement (CRED-06). The last amount he writes stays. */
export async function setCharges(session: Session, cardId: string, month: string, input: Input): Promise<Result<Charges>> {
  const { db, userId, actor } = session;
  const { cents } = input;
  if (!isMonth(month)) return invalid("the month must be like 2027-01");
  if (!isCents(cents)) return invalid("cents must be an integer, 0 or more");
  if (!(await db.prepare("SELECT id FROM cards WHERE id = ? AND user_id = ?").bind(cardId, userId).first())) return notFound;
  const before = await db.prepare("SELECT card_id AS cardId, month, cents FROM statement_charges WHERE card_id = ? AND month = ?").bind(cardId, month).first<Charges>();
  const after: Charges = { cardId, month, cents };
  const now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO statement_charges (card_id, month, user_id, cents, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (card_id, month) DO UPDATE SET cents = excluded.cents, updated_at = excluded.updated_at WHERE cents <> excluded.cents`,
      )
      .bind(cardId, month, userId, cents, now),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: before ? "update" : "create", entity: "statement_charges", entityId: `${cardId}/${month}`, before, after }),
  ]);
  return { ok: true, value: after };
}
