// His expenses (docs/specs/loading.md, docs/specs/expenses.md, docs/specs/dollars.md).

import { daysOf } from "../web/rules/days.js";
import { partsHere } from "../web/rules/debts.js";
import { pesosOf } from "../web/rules/expense.js";
import { auditIfChanged } from "./core/audit";
import { learnFrom } from "./learned";
import { debtCategoryOf } from "./lists";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import { checkShares, savedShares, type Share } from "./shares";
import type { Session } from "./users";

const PHRASE_MAX = 500;
const DETAIL_MAX = 200;
export const CENTS_MAX = 1e13;
const RATE_MAX = 1e9;

const KINDS = ["expense", "owed"] as const;
const CURRENCIES = ["ARS", "USD"] as const;
const RATE_SOURCES = ["bancor", "ciudad", "manual"] as const;
const METHODS = ["account", "cash", "card"] as const;

/** What he can change. */
interface Data {
  kind: (typeof KINDS)[number];
  detail: string | null;
  amount: { cents: number; currency: (typeof CURRENCIES)[number] } | null;
  rate: { cents: number; source: (typeof RATE_SOURCES)[number]; day: string } | null;
  categoryId: string | null;
  date: string;
  payment: { method: "account" | "cash" } | { method: "card"; cardId: string | null };
  installments: number;
  /** YYYY-MM: the first statement of the instalments that come from before Guita (CRED-14). */
  fromMonth: string | null;
  /** What is with somebody; the rest is his (EXP-05). */
  shares: Share[];
}

export interface Expense extends Data {
  id: string;
  phrase: string;
  pesosCents: number | null;
  loadedAt: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  discardedAt: string | null;
}

interface Row {
  id: string;
  kind: Data["kind"];
  phrase: string;
  detail: string | null;
  amount_cents: number | null;
  currency: "ARS" | "USD";
  rate_cents: number | null;
  rate_source: (typeof RATE_SOURCES)[number] | null;
  rate_day: string | null;
  pesos_cents: number | null;
  category_id: string | null;
  spent_on: string;
  payment_method: (typeof METHODS)[number];
  card_id: string | null;
  installments: number;
  from_month: string | null;
  shares: string;
  loaded_at: string;
  created_at: string;
  updated_at: string;
  version: number;
  discarded_at: string | null;
}

const fromRow = (row: Row): Expense => ({
  id: row.id,
  kind: row.kind,
  phrase: row.phrase,
  detail: row.detail,
  amount: row.amount_cents === null ? null : { cents: row.amount_cents, currency: row.currency },
  rate: row.rate_cents === null ? null : { cents: row.rate_cents, source: row.rate_source!, day: row.rate_day! },
  pesosCents: row.pesos_cents,
  categoryId: row.category_id,
  date: row.spent_on,
  payment: row.payment_method === "card" ? { method: "card", cardId: row.card_id } : { method: row.payment_method },
  installments: row.installments,
  fromMonth: row.from_month,
  shares: JSON.parse(row.shares) as Share[],
  loadedAt: row.loaded_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  version: row.version,
  discardedAt: row.discarded_at,
});

/** The columns that may change, in the shape of the table. */
const toColumns = (expense: Expense) => ({
  phrase: expense.phrase,
  kind: expense.kind,
  detail: expense.detail,
  amount_cents: expense.amount?.cents ?? null,
  currency: expense.amount?.currency ?? "ARS",
  rate_cents: expense.rate?.cents ?? null,
  rate_source: expense.rate?.source ?? null,
  rate_day: expense.rate?.day ?? null,
  pesos_cents: expense.pesosCents,
  category_id: expense.categoryId,
  spent_on: expense.date,
  payment_method: expense.payment.method,
  card_id: expense.payment.method === "card" ? expense.payment.cardId : null,
  installments: expense.installments,
  from_month: expense.fromMonth,
  shares: JSON.stringify(expense.shares),
  updated_at: expense.updatedAt,
  discarded_at: expense.discardedAt,
});

// ---------- reading ----------

/** The same as `missingOf` (web/rules/expense.js), asked to the database. A test compares both. */
const TO_COMPLETE = `(kind = 'owed' OR detail IS NULL OR category_id IS NULL OR pesos_cents IS NULL
  OR (payment_method = 'card' AND card_id IS NULL))`;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
type Invalid = { ok: false; error: "invalid"; message: string };

/** The expenses of a month, the ones to complete or the discarded ones: what the app asks for. */
export async function findExpenses(session: Session, { month, state }: { month?: string; state?: string }): Promise<{ ok: true; value: Expense[] } | Invalid> {
  if ((month === undefined) === (state === undefined)) return invalid("use either month or state");
  if (month !== undefined && !isMonth(month)) return invalid("month must be like 2027-01");
  if (state !== undefined && !isOneOf(["to_complete", "discarded"], state)) return invalid("state must be to_complete or discarded");
  return { ok: true, value: await listExpenses(session, { month, state }) };
}

/** The totals of a month and of its days (DAY-01 to DAY-05). */
export async function monthTotals(session: Session, month: string): Promise<{ ok: true; value: { month: string } & ReturnType<typeof daysOf> } | Invalid> {
  if (!isMonth(month)) return invalid("month must be like 2027-01");
  const [expenses, debt] = await Promise.all([listExpenses(session, { month }), debtCategoryOf(session)]);
  return { ok: true, value: { month, ...daysOf(expenses.map((expense) => ({ ...expense, parts: partsHere(expense, debt) }))) } };
}

interface Filter {
  month?: string;
  state?: "to_complete" | "discarded";
  /** From that day on, and up to that one. */
  from?: string;
  to?: string;
  method?: Row["payment_method"];
  /** Only the ones with a part that is with somebody (ADR-0025). */
  withSomebody?: boolean;
}

/** From newest to oldest. Without a filter, all the ones that count. */
export async function listExpenses({ db, userId }: Session, { month, state, from, to, method, withSomebody }: Filter): Promise<Expense[]> {
  const conditions = ["user_id = ?", state === "discarded" ? "discarded_at IS NOT NULL" : "discarded_at IS NULL"];
  if (state === "to_complete") conditions.push(TO_COMPLETE);
  const [first, last] = month ? [`${month}-01`, `${month}-31`] : [from, to];
  if (first) conditions.push("spent_on >= ?");
  if (last) conditions.push("spent_on <= ?");
  if (method) conditions.push("payment_method = ?");
  if (withSomebody) conditions.push("shares <> '[]'");
  const { results } = await db
    .prepare(`SELECT * FROM expenses WHERE ${conditions.join(" AND ")} ORDER BY spent_on DESC, loaded_at DESC, id`)
    .bind(userId, ...[first, last, method].filter((value) => value !== undefined))
    .all<Row>();
  return results.map(fromRow);
}

async function find({ db, userId }: Session, id: string): Promise<Expense | null> {
  const row = await db.prepare("SELECT * FROM expenses WHERE id = ? AND user_id = ?").bind(id, userId).first<Row>();
  return row ? fromRow(row) : null;
}

// ---------- writing ----------

/** Saves an expense, complete or not. Sending it again (LOAD-07) returns the one already saved, as it is now. */
export async function createExpense(session: Session, input: Record<string, unknown>): Promise<Result<Expense>> {
  const { db, userId, actor } = session;
  const id = idFrom(input.id);
  if (!id) return invalid("id must be a UUID");
  if (!isPhrase(input.phrase)) return invalid(PHRASE_RULE);
  const loadedAt = typeof input.loadedAt === "string" ? new Date(input.loadedAt) : new Date(NaN);
  if (Number.isNaN(loadedAt.getTime())) return invalid("loadedAt must be a date and time");
  const read = await readData(session, input, {
    kind: "expense",
    detail: null,
    amount: null,
    rate: null,
    categoryId: null,
    date: "",
    payment: { method: "account" },
    installments: 1,
    fromMonth: null,
    shares: [],
  });
  if (!read.ok) return read;

  const now = new Date().toISOString();
  const expense: Expense = {
    ...read.data,
    id,
    phrase: input.phrase,
    pesosCents: pesosOf(read.data),
    loadedAt: loadedAt.toISOString(),
    createdAt: now,
    updatedAt: now,
    version: 1,
    discardedAt: null,
  };
  const row = { id, user_id: userId, loaded_at: expense.loadedAt, created_at: now, ...toColumns(expense) };
  const columns = Object.keys(row);
  const [insert] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO expenses (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "expenses", entityId: id, before: null, after: expense }),
    ...lessons(session, expense, read.isDebt),
  ]);
  if (insert?.meta.changes === 1) return { ok: true, value: expense, created: true };

  const existing = await find(session, id);
  if (!existing) return invalid("id is already in use");
  return existing.phrase === expense.phrase && existing.loadedAt === expense.loadedAt ? { ok: true, value: existing } : conflict(existing);
}

const CHANGEABLE = ["phrase", "kind", "detail", "amount", "rate", "categoryId", "date", "payment", "installments", "fromMonth", "shares", "discarded"];

/** Changes what is sent and leaves the rest; `discarded` discards or restores (MOV-02). */
export async function updateExpense(session: Session, id: string, input: Record<string, unknown>): Promise<Result<Expense>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (input.discarded !== undefined && typeof input.discarded !== "boolean") return invalid("discarded must be true or false");
  if (input.phrase !== undefined && !isPhrase(input.phrase)) return invalid(PHRASE_RULE);
  if (!CHANGEABLE.some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await find(session, id);
  if (!before) return notFound;
  if (before.version !== input.version) return conflict(before);
  const read = await readData(session, input, before);
  if (!read.ok) return read;

  const now = new Date().toISOString();
  const after: Expense = {
    ...before,
    ...read.data,
    phrase: input.phrase ?? before.phrase,
    pesosCents: pesosOf(read.data),
    updatedAt: now,
    version: before.version + 1,
    discardedAt: input.discarded === undefined ? before.discardedAt : input.discarded ? (before.discardedAt ?? now) : null,
  };
  const teaches = after.categoryId !== before.categoryId || after.detail !== before.detail;
  const columns = toColumns(after);
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE expenses SET ${Object.keys(columns).map((column) => `${column} = ?`).join(", ")}, version = version + 1
         WHERE id = ? AND user_id = ? AND version = ?`,
      )
      .bind(...Object.values(columns), id, userId, before.version),
    auditIfChanged(db, {
      userId,
      changedAt: now,
      actor,
      operation: after.discardedAt && !before.discardedAt ? "delete" : "update",
      entity: "expenses",
      entityId: id,
      before,
      after,
    }),
    ...(teaches ? lessons(session, after, read.isDebt) : []),
  ]);
  if (update?.meta.changes === 1) return { ok: true, value: after };

  // It changed between our read and our update.
  const current = await find(session, id);
  return current ? conflict(current) : notFound;
}

/** In a debt and in what pays one the detail is a person, so nothing is learned: "cena con Persona" is not a debt. */
function lessons(session: Session, expense: Expense, isDebt: boolean): D1PreparedStatement[] {
  const { id, version, detail, categoryId, shares } = expense;
  return detail && categoryId && !isDebt && !shares.some(({ settles }) => settles) ? learnFrom(session, { id, version, detail, categoryId }, expense.updatedAt) : [];
}

// ---------- checking what arrives ----------

type Read = { ok: true; data: Data; isDebt: boolean } | Invalid;

/** `base` with what was sent on top, or what is wrong with it. */
async function readData(session: Session, input: Record<string, unknown>, base: Data): Promise<Read> {
  const { db, userId } = session;
  const pick = <K extends keyof Data>(key: K): unknown => (input[key] === undefined ? base[key] : input[key]);

  const kind = pick("kind");
  if (!isOneOf(KINDS, kind)) return invalid(`kind must be ${KINDS.join(" or ")}`);

  const detail = pick("detail");
  if (detail !== null && (typeof detail !== "string" || detail.trim().length > DETAIL_MAX)) {
    return invalid(`detail must be a text of up to ${DETAIL_MAX} characters`);
  }

  const amount = pick("amount");
  if (amount !== null && !isAmount(amount)) {
    return invalid("amount must have cents (an integer other than 0) and currency (ARS or USD)");
  }

  const rate = pick("rate");
  if (rate !== null && !isRate(rate)) {
    return invalid("rate must have cents, source and day");
  }

  const date = pick("date");
  if (!isDay(date)) return invalid("date must be a real day, like 2027-01-15");

  const payment = pick("payment");
  if (!isObject(payment) || !isOneOf(METHODS, payment.method)) return invalid(`payment.method must be ${METHODS.join(", ")}`);
  const withCard = payment.method === "card";
  const cardId = withCard ? (payment.cardId ?? null) : null;

  const installments = withCard ? pick("installments") : 1;
  if (!isInteger(installments, 99) || installments < 1) return invalid("installments must be between 1 and 99");
  const fromMonth = withCard ? pick("fromMonth") : null;
  if (fromMonth !== null && !isMonth(fromMonth)) return invalid("fromMonth must be null or like 2027-01");

  // Another person's category or card is the same as one that does not exist (ADR-0019).
  const categoryId = pick("categoryId");
  const [category, card] = await Promise.all([
    typeof categoryId === "string"
      ? db.prepare("SELECT role FROM categories WHERE id = ? AND user_id = ?").bind(categoryId, userId).first<{ role: string | null }>()
      : null,
    typeof cardId === "string" ? db.prepare("SELECT id FROM cards WHERE id = ? AND user_id = ?").bind(cardId, userId).first() : null,
  ]);
  if (categoryId !== null && !category) return invalid("that category does not exist");
  if (cardId !== null && !card) return invalid("that card does not exist");

  const data: Data = {
    kind,
    detail: detail?.trim() || null,
    amount: amount && { cents: amount.cents, currency: amount.currency },
    rate: rate && amount?.currency === "USD" ? { cents: rate.cents, source: rate.source, day: rate.day } : null,
    categoryId: categoryId as string | null,
    date,
    payment: payment.method === "card" ? { method: "card", cardId: cardId as string | null } : { method: payment.method },
    installments,
    fromMonth,
    shares: [],
  };
  if (!Number.isSafeInteger(pesosOf(data) ?? 0)) return invalid("the amount is too large");
  const shares = await checkShares(session, pick("shares"), data.amount?.cents ?? null);
  if (!shares.ok) return shares;
  data.shares = await savedShares(session, shares.value);
  return { ok: true, data, isDebt: category?.role === "debt" };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isInteger = (value: unknown, max: number): value is number => Number.isInteger(value) && Math.abs(value as number) <= max;
const PHRASE_RULE = `phrase must be a text of up to ${PHRASE_MAX} characters`;
const isPhrase = (value: unknown): value is string => typeof value === "string" && value.length <= PHRASE_MAX;
const isAmount = (value: unknown): value is NonNullable<Data["amount"]> =>
  isObject(value) && isInteger(value.cents, CENTS_MAX) && value.cents !== 0 && isOneOf(CURRENCIES, value.currency);
const isRate = (value: unknown): value is NonNullable<Data["rate"]> =>
  isObject(value) && isInteger(value.cents, RATE_MAX) && value.cents > 0 && isOneOf(RATE_SOURCES, value.source) && isDay(value.day);
const isOneOf = <T extends string>(options: readonly T[], value: unknown): value is T => options.includes(value as T);

export const isMonth = (value: unknown): value is string => typeof value === "string" && MONTH.test(value);

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}
