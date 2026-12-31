// His months and what he estimates in each one (docs/specs/budget.md, ADR-0023). The numbers come from
// web/rules/month.js; here is what is saved and what is refused.

import { countedIn } from "../web/rules/credit.js";
import { lastDay, leftOver, leftToShare, linesOf, suggestionOf } from "../web/rules/month.js";
import { auditIfChanged } from "./core/audit";
import { CENTS_MAX, isDay, listExpenses } from "./expenses";
import { incomesOf, type Income } from "./incomes";
import { categories } from "./lists";
import { listPayments, type Payment } from "./payments";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import { today } from "./today";
import type { Session } from "./users";

const REASON_MAX = 200;

/** A month as it is saved. */
interface Saved {
  id: string;
  startedOn: string;
  salaryCents: number;
  /** Written by hand (BUD-13); 0 if they are inside. */
  cardsCents: number;
  /** The cards are inside the estimates and are calculated (BUD-20, BUD-23). */
  cardsInside: boolean;
  savingsCents: number;
  /** Null while it is a draft. */
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  discardedAt: string | null;
}

/** With the day before the next one started; null while it is open or a draft (BUD-08). */
type Summary = Saved & { endsOn: string | null };

type Groups = ReturnType<typeof linesOf>;
export type Budget = Summary & {
  incomes: Income[];
  /** What it counts of the cards, paid or not. */
  cardsDueCents: number;
  leftToShareCents: number;
  leftOverCents: number;
  /** What was left of the previous month until this one starts, for him to add it or not (BUD-19). */
  previousLeftOverCents: number | null;
  lines: Groups;
  previousLines: Groups | null;
};

interface Estimate {
  id: string;
  budgetId: string;
  categoryId: string;
  cents: number;
  planned: boolean;
  ongoing: boolean;
  reason: string | null;
}

interface Row {
  id: string;
  started_on: string;
  salary_cents: number;
  cards_cents: number;
  cards_inside: number;
  savings_cents: number;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  discarded_at: string | null;
}

interface EstimateRow {
  id: string;
  budget_id: string;
  category_id: string;
  cents: number;
  planned: number;
  ongoing: number;
  reason: string | null;
}

type Input = Record<string, unknown>;

const fromRow = (row: Row): Saved => ({
  id: row.id,
  startedOn: row.started_on,
  salaryCents: row.salary_cents,
  cardsCents: row.cards_cents,
  cardsInside: row.cards_inside === 1,
  savingsCents: row.savings_cents,
  confirmedAt: row.confirmed_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  version: row.version,
  discardedAt: row.discarded_at,
});

const estimateFrom = (row: EstimateRow): Estimate => ({
  id: row.id,
  budgetId: row.budget_id,
  categoryId: row.category_id,
  cents: row.cents,
  planned: row.planned === 1,
  ongoing: row.ongoing === 1,
  reason: row.reason,
});

// ---------- reading ----------

/** The ones that count, from newest to oldest. */
export async function listBudgets({ db, userId }: Session): Promise<Summary[]> {
  const { results } = await db.prepare("SELECT * FROM budgets WHERE user_id = ? AND discarded_at IS NULL ORDER BY started_on DESC").bind(userId).all<Row>();
  const all = results.map(fromRow);
  return all.map((one, i) => {
    const next = all[i - 1];
    return { ...one, endsOn: next?.confirmedAt ? dayBefore(next.startedOn) : null };
  });
}

export async function getBudget(session: Session, id: string): Promise<Result<Budget>> {
  const one = await find(session, id);
  return one ? { ok: true, value: await withNumbers(session, one) } : notFound;
}

async function find({ db, userId }: Session, id: string): Promise<Saved | null> {
  const row = await db.prepare("SELECT * FROM budgets WHERE id = ? AND user_id = ?").bind(id, userId).first<Row>();
  return row ? fromRow(row) : null;
}

/** In the order he put them: the original plan first, and then each adjustment. */
async function estimatesOf({ db, userId }: Session, budgetId: string): Promise<Estimate[]> {
  const { results } = await db
    .prepare("SELECT * FROM estimates WHERE user_id = ? AND budget_id = ? ORDER BY planned DESC, created_at, rowid")
    .bind(userId, budgetId)
    .all<EstimateRow>();
  return results.map(estimateFrom);
}

interface Numbers {
  lines: Groups;
  cardsDueCents: number;
}

/**
 * What was planned, spent and has to be paid in each category from the day a month started. `months` are the ones that had
 * started by then: what is not paid goes to the last one (CRED-19).
 */
async function numbersFrom(session: Session, one: Saved, to: string | null, payments: Payment[], months: Saved[]): Promise<Numbers> {
  const [itsCategories, estimates, expenses] = await Promise.all([
    categories.list(session),
    estimatesOf(session, one.id),
    listExpenses(session, { from: one.startedOn, to: to ?? undefined }),
  ]);
  const month = {
    from: one.startedOn,
    to: to ?? lastDay(one.startedOn, today()),
    months,
    chargesId: itsCategories.find(({ role }) => role === "card_charges")?.id ?? null,
    cardsByHand: !one.cardsInside,
  };
  const ofCards = countedIn(payments.filter(({ cardId }) => cardId), month);
  return {
    lines: linesOf({ categories: itsCategories, estimates, expenses, payments: countedIn(payments, month) }),
    cardsDueCents: ofCards.reduce((total, { pesosCents }) => total + pesosCents, 0),
  };
}

/** The ones that had started when he looks at one of them, or builds it. */
const startedWith = (all: Saved[], one: Saved) => [...all.filter(({ confirmedAt, id }) => confirmedAt && id !== one.id), one];

/** Its money, without the cards if they are inside the estimates: they would be subtracted twice (BUD-20). */
const moneyOf = (one: Saved, incomes: Income[]) => ({ ...one, incomes, cardsCents: one.cardsInside ? null : one.cardsCents });

/** The month before one that starts that day. A draft is not before anything. */
const previousOf = (all: Saved[], startedOn: string) => all.find((one) => one.confirmedAt && one.startedOn < startedOn);

/** The same month, with everything that is calculated (ADR-0018). */
async function withNumbers(session: Session, one: Saved): Promise<Budget> {
  const all = await listBudgets(session);
  const endsOn = all.find(({ id }) => id === one.id)?.endsOn ?? null;
  const previous = previousOf(all, one.startedOn);
  const payments = await listPayments(session);
  const months = startedWith(all, one);
  const [{ lines, cardsDueCents }, incomes, before, previousIncomes] = await Promise.all([
    numbersFrom(session, one, endsOn, payments, months),
    incomesOf(session, one.id),
    previous ? numbersFrom(session, previous, dayBefore(one.startedOn), payments, months) : null,
    previous ? incomesOf(session, previous.id) : [],
  ]);
  const money = moneyOf(one, incomes);
  return {
    ...one,
    endsOn,
    incomes,
    cardsDueCents,
    leftToShareCents: leftToShare(money, lines),
    leftOverCents: leftOver(money, lines),
    previousLeftOverCents: previous && before ? leftOver(moneyOf(previous, previousIncomes), before.lines) : null,
    lines,
    previousLines: before?.lines ?? null,
  };
}

const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

// ---------- writing ----------

/** Starts building a month, with what it suggests in each category (BUD-02, BUD-10). */
export async function createBudget(session: Session, input: Input): Promise<Result<Budget>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  const now = new Date().toISOString();
  const { cardsInside = false } = input;
  if (typeof cardsInside !== "boolean") return invalid("cardsInside must be true or false");
  const data = readData(input, { startedOn: "", salaryCents: -1, cardsCents: 0, savingsCents: 0, cardsInside });
  if (!data.ok) return data;

  const existing = await find(session, id);
  if (existing) return { ok: true, value: await withNumbers(session, existing) };
  const all = await listBudgets(session);
  const draft = all.find(({ confirmedAt }) => !confirmedAt);
  if (draft) return conflict(await withNumbers(session, draft));
  if (all[0] && data.value.startedOn <= all[0].startedOn) return invalid("a month has to start after the last one");

  const one: Saved = { id, ...data.value, confirmedAt: null, createdAt: now, updatedAt: now, version: 1, discardedAt: null };
  const columns = { id, user_id: userId, ...toColumns(one), created_at: now };
  const suggested = await suggestions(session, one, all);
  const [insert] = await db.batch([
    db
      .prepare(`INSERT OR IGNORE INTO budgets (${Object.keys(columns).join(", ")}) VALUES (${Object.keys(columns).map(() => "?").join(", ")})`)
      .bind(...Object.values(columns)),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "budgets", entityId: id, before: null, after: one }),
    // If the month was not saved (another request was first), neither are these: they would point to nothing.
    ...suggested.flatMap((estimate) => addition(session, estimate, now)),
  ]);
  if (insert?.meta.changes === 1) return { ok: true, value: await withNumbers(session, one), created: true };
  const first = (await listBudgets(session)).find(({ confirmedAt }) => !confirmedAt);
  return first ? conflict(await withNumbers(session, first)) : invalid("id is already in use");
}

/** One estimate per category or sub-category in use that has something to suggest, at least what it has to pay (BUD-21). */
async function suggestions(session: Session, one: Saved, all: Saved[]): Promise<Estimate[]> {
  const previous = previousOf(all, one.startedOn);
  const payments = await listPayments(session);
  const months = startedWith(all, one);
  const [its, before, itsCategories] = await Promise.all([
    numbersFrom(session, one, null, payments, months),
    previous ? numbersFrom(session, previous, dayBefore(one.startedOn), payments, months) : null,
    categories.list(session),
  ]);
  const [now, past] = [its.lines, before?.lines ?? []].map((groups) => {
    const lines = groups.flatMap((group) => (group.inside.length ? group.inside : [group]));
    return new Map(lines.map((line) => [line.categoryId, line]));
  }) as [Map<string | null, Groups[number]["inside"][number]>, Map<string | null, Groups[number]["inside"][number]>];
  return itsCategories
    .filter(({ archivedAt }) => !archivedAt)
    .flatMap(({ id: categoryId }) => {
      const { committed = 0, fixed = 0 } = now.get(categoryId) ?? {};
      const cents = suggestionOf(past.get(categoryId) ?? { ongoing: null, spent: 0, adjusted: null }, committed + fixed);
      if (cents === null) return [];
      return [{ id: crypto.randomUUID(), budgetId: one.id, categoryId, cents, planned: true, ongoing: false, reason: null }];
    });
}

const CHANGEABLE = ["startedOn", "salaryCents", "cardsCents", "savingsCents", "confirmed", "discarded"];

/** Corrects a month, starts it (BUD-03) or undoes it (BUD-08). */
export async function updateBudget(session: Session, id: string, input: Input): Promise<Result<Budget>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (input.confirmed !== undefined && input.confirmed !== true) return invalid("confirmed can only be true");
  if (input.discarded !== undefined && typeof input.discarded !== "boolean") return invalid("discarded must be true or false");
  if (input.cardsInside !== undefined) return invalid("cardsInside does not change once the month is created");
  if (!CHANGEABLE.some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await find(session, id);
  if (!before) return notFound;
  if (before.version !== input.version) return conflict(await withNumbers(session, before));
  const data = readData(input, before);
  if (!data.ok) return data;

  const now = new Date().toISOString();
  const after: Saved = {
    ...before,
    ...data.value,
    confirmedAt: before.confirmedAt ?? (input.confirmed ? now : null),
    updatedAt: now,
    version: before.version + 1,
    discardedAt: input.discarded === undefined ? before.discardedAt : input.discarded ? (before.discardedAt ?? now) : null,
  };
  const wrong = misplaced(before, after, await listBudgets(session));
  if (wrong) return invalid(wrong);
  if (after.confirmedAt && !before.confirmedAt && (await withNumbers(session, after)).leftToShareCents < 0) {
    return invalid("it is below zero, so it cannot start");
  }

  const columns = toColumns(after);
  const [update] = await db.batch([
    // OR IGNORE: if another one took its day in the meantime, the unique index leaves this one as it was.
    db
      .prepare(
        `UPDATE OR IGNORE budgets SET ${Object.keys(columns).map((column) => `${column} = ?`).join(", ")}, version = version + 1
         WHERE id = ? AND user_id = ? AND version = ?`,
      )
      .bind(...Object.values(columns), id, userId, before.version),
    auditIfChanged(db, {
      userId,
      changedAt: now,
      actor,
      operation: after.discardedAt && !before.discardedAt ? "delete" : "update",
      entity: "budgets",
      entityId: id,
      before,
      after,
    }),
  ]);
  if (update?.meta.changes === 1) return { ok: true, value: await withNumbers(session, after) };
  const current = await find(session, id);
  return current ? conflict(await withNumbers(session, current)) : notFound;
}

/** Why it cannot be there: the months keep their order, and only the last one is undone or brought back (BUD-07, BUD-08). */
function misplaced(before: Saved, after: Saved, all: Saved[]): string | null {
  const others = all.filter(({ id }) => id !== before.id);
  if (!!before.discardedAt !== !!after.discardedAt) {
    if (others.some(({ startedOn }) => startedOn >= after.startedOn)) return "only the last month can be undone or brought back";
    if (!after.discardedAt && !after.confirmedAt && others.some(({ confirmedAt }) => !confirmedAt)) return "there is another one being built";
  }
  if (after.discardedAt) return null;
  const moved = others.some(({ startedOn }) => startedOn === after.startedOn || startedOn < before.startedOn !== startedOn < after.startedOn);
  return moved ? "it has to start between the previous month and the next one" : null;
}

/** Puts an estimate in a draft, or adjusts it in the month that is open (BUD-04). The answer is the month. */
export async function addEstimate(session: Session, budgetId: string, input: Input): Promise<Result<Budget>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  const { categoryId, cents, ongoing = false, reason = null } = input;
  if (!isCents(cents)) return invalid("cents must be an integer, 0 or more");
  if (typeof ongoing !== "boolean") return invalid("ongoing must be true or false");
  if (reason !== null && (typeof reason !== "string" || reason.trim().length > REASON_MAX)) return invalid(`reason must be a text of up to ${REASON_MAX} characters`);

  const one = (await listBudgets(session)).find((budget) => budget.id === budgetId);
  if (!one) return notFound;
  const category = (await categories.list(session)).find((each) => each.id === categoryId);
  if (!category) return invalid("that category does not exist");

  const estimate: Estimate = { id, budgetId, categoryId: category.id, cents, planned: !one.confirmedAt, ongoing, reason: reason?.trim() || null };
  if (estimate.planned && (estimate.ongoing || estimate.reason)) return invalid("only an adjustment is from now on or has a reason");
  const estimates = await estimatesOf(session, budgetId);
  const sent = estimates.find((each) => each.id === id);
  if (sent && !estimate.planned) {
    return JSON.stringify(sent) === JSON.stringify(estimate) ? { ok: true, value: await withNumbers(session, one) } : invalid("id is already in use");
  }
  if (one.endsOn) return invalid("that month has ended");

  const now = new Date().toISOString();
  const before = estimate.planned && estimates.find((each) => each.categoryId === category.id);
  const [saved] = await db.batch(
    before
      ? [
          db.prepare("UPDATE estimates SET cents = ?, updated_at = ? WHERE id = ? AND user_id = ? AND cents <> ?").bind(cents, now, before.id, userId, cents),
          auditIfChanged(db, { userId, changedAt: now, actor, operation: "update", entity: "estimates", entityId: before.id, before, after: { ...before, cents } }),
        ]
      : addition(session, estimate, now),
  );
  if (!before && saved?.meta.changes !== 1) return invalid("id is already in use");
  return { ok: true, value: await withNumbers(session, one), created: !before };
}

/** A new estimate and its record, unless its month is not there. */
function addition({ db, userId, actor }: Session, estimate: Estimate, now: string): D1PreparedStatement[] {
  const { id, budgetId, categoryId, cents, planned, ongoing, reason } = estimate;
  return [
    db
      .prepare(
        `INSERT OR IGNORE INTO estimates (id, user_id, budget_id, category_id, cents, planned, ongoing, reason, created_at, updated_at)
         SELECT ?, user_id, id, ?, ?, ?, ?, ?, ?, ? FROM budgets WHERE id = ? AND user_id = ?`,
      )
      .bind(id, categoryId, cents, Number(planned), Number(ongoing), reason, now, now, budgetId, userId),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "estimates", entityId: id, before: null, after: estimate }),
  ];
}

const toColumns = (one: Saved) => ({
  started_on: one.startedOn,
  salary_cents: one.salaryCents,
  cards_cents: one.cardsCents,
  cards_inside: Number(one.cardsInside),
  savings_cents: one.savingsCents,
  confirmed_at: one.confirmedAt,
  updated_at: one.updatedAt,
  discarded_at: one.discardedAt,
});

// ---------- checking what arrives ----------

type Data = Pick<Saved, "startedOn" | "salaryCents" | "cardsCents" | "savingsCents" | "cardsInside">;

/** `base` with what was sent on top, or what is wrong with it. */
function readData(input: Input, base: Data): { ok: true; value: Data } | ReturnType<typeof invalid> {
  const { startedOn = base.startedOn, salaryCents = base.salaryCents, cardsCents = base.cardsCents, savingsCents = base.savingsCents } = input;
  if (!isDay(startedOn)) return invalid("startedOn must be a real day, like 2027-01-04");
  if (!isCents(salaryCents) || !isCents(cardsCents) || !isCents(savingsCents)) return invalid("salaryCents, cardsCents and savingsCents must be integers, 0 or more");
  if (base.cardsInside && cardsCents) return invalid("the cards are inside the estimates, so there is no cardsCents");
  return { ok: true, value: { startedOn, salaryCents, cardsCents, savingsCents, cardsInside: base.cardsInside } };
}

const isCents = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= CENTS_MAX;
