// The other incomes of a month: a bonus, a freelance job, what was left of the previous one (BUD-18, BUD-19, ADR-0023).
// Every answer is the month with its new numbers.

import { getBudget, listBudgets, type Budget } from "./budgets";
import { auditIfChanged } from "./core/audit";
import { CENTS_MAX, isDay } from "./expenses";
import { idFrom, invalid, notFound, type Result } from "./result";
import type { Session } from "./users";

const DETAIL_MAX = 200;

export interface Income {
  id: string;
  budgetId: string;
  kind: "other" | "left_over";
  cents: number;
  date: string;
  detail: string | null;
  version: number;
  discardedAt: string | null;
}

interface Row {
  id: string;
  budget_id: string;
  kind: Income["kind"];
  cents: number;
  received_on: string;
  detail: string | null;
  version: number;
  discarded_at: string | null;
}

type Input = Record<string, unknown>;

const fromRow = (row: Row): Income => ({
  id: row.id,
  budgetId: row.budget_id,
  kind: row.kind,
  cents: row.cents,
  date: row.received_on,
  detail: row.detail,
  version: row.version,
  discardedAt: row.discarded_at,
});

/** The ones of a month that count, by day. */
export async function incomesOf({ db, userId }: Session, budgetId: string): Promise<Income[]> {
  const { results } = await db
    .prepare("SELECT * FROM incomes WHERE user_id = ? AND budget_id = ? AND discarded_at IS NULL ORDER BY received_on, created_at, id")
    .bind(userId, budgetId)
    .all<Row>();
  return results.map(fromRow);
}

async function find({ db, userId }: Session, id: string): Promise<Income | null> {
  const row = await db.prepare("SELECT * FROM incomes WHERE id = ? AND user_id = ?").bind(id, userId).first<Row>();
  return row ? fromRow(row) : null;
}

export async function addIncome(session: Session, budgetId: string, input: Input): Promise<Result<Budget>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  const { kind = "other" } = input;
  if (kind !== "other" && kind !== "left_over") return invalid("kind must be other or left_over");
  const data = readData(input, { cents: 0, date: "", detail: null });
  if (!data.ok) return data;
  const month = (await listBudgets(session)).find((one) => one.id === budgetId);
  if (!month) return notFound;

  const income: Income = { id, budgetId, kind, ...data.value, version: 1, discardedAt: null };
  const sent = await find(session, id);
  if (sent) {
    const same = sent.budgetId === budgetId && sent.kind === kind && (sent.version > 1 || JSON.stringify(sent) === JSON.stringify(income));
    return same ? getBudget(session, budgetId) : invalid("id is already in use");
  }
  if (month.endsOn) return invalid("that month has ended");

  const now = new Date().toISOString();
  const [insert] = await db.batch([
    // OR IGNORE: the unique index leaves out a second `left_over`.
    db
      .prepare("INSERT OR IGNORE INTO incomes (id, user_id, budget_id, kind, cents, received_on, detail, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, userId, budgetId, kind, income.cents, income.date, income.detail, now, now),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "incomes", entityId: id, before: null, after: income }),
  ]);
  if (insert?.meta.changes !== 1) return invalid("what was left is already added, or the id is in use");
  const after = await getBudget(session, budgetId);
  return after.ok ? { ...after, created: true } : after;
}

/** Corrects it, takes it out or puts it back. */
export async function updateIncome(session: Session, id: string, input: Input): Promise<Result<Budget>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (input.discarded !== undefined && typeof input.discarded !== "boolean") return invalid("discarded must be true or false");
  if (!["cents", "date", "detail", "discarded"].some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await find(session, id);
  if (!before) return notFound;
  const data = readData(input, before);
  if (!data.ok) return data;

  const now = new Date().toISOString();
  const after: Income = {
    ...before,
    ...data.value,
    version: before.version + 1,
    discardedAt: input.discarded === undefined ? before.discardedAt : input.discarded ? (before.discardedAt ?? now) : null,
  };
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE OR IGNORE incomes SET cents = ?, received_on = ?, detail = ?, discarded_at = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND user_id = ? AND version = ?`,
      )
      .bind(after.cents, after.date, after.detail, after.discardedAt, now, id, userId, input.version),
    auditIfChanged(db, {
      userId,
      changedAt: now,
      actor,
      operation: after.discardedAt && !before.discardedAt ? "delete" : "update",
      entity: "incomes",
      entityId: id,
      before,
      after,
    }),
  ]);
  const month = await getBudget(session, before.budgetId);
  if (!month.ok || update?.meta.changes === 1) return month;
  return { ok: false, error: "conflict", current: month.value };
}

type Data = Pick<Income, "cents" | "date" | "detail">;

function readData(input: Input, base: Data): { ok: true; value: Data } | ReturnType<typeof invalid> {
  const { cents = base.cents, date = base.date, detail = base.detail } = input;
  if (!Number.isInteger(cents) || (cents as number) < 1 || (cents as number) > CENTS_MAX) return invalid("cents must be an integer, more than 0");
  if (!isDay(date)) return invalid("date must be a real day, like 2027-01-18");
  if (detail !== null && (typeof detail !== "string" || detail.trim().length > DETAIL_MAX)) return invalid(`detail must be a text of up to ${DETAIL_MAX} characters`);
  return { ok: true, value: { cents: cents as number, date, detail: detail?.trim() || null } };
}
