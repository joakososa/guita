// Taking his data out of the app (docs/specs/download.md).

import { missingOf } from "../web/rules/expense.js";
import { listExpenses } from "./expenses";
import { cards, categories } from "./lists";
import type { Session } from "./users";

/** Changes when the tables do, so that whoever rebuilds from a file knows what it has. */
const SCHEMA_VERSION = 8;

/** The tables with rows of his, in the order in which they can be loaded into an empty database. */
const TABLES = ["users", "categories", "people", "cards", "card_dates", "debts", "expenses", "recurring", "recurring_amounts", "payments", "statement_charges", "card_rules", "budgets", "incomes", "estimates", "learned", "downloads", "audit_log"] as const;

/** Every row of his, as it is in the database, and records that he downloaded it. */
export async function downloadEverything({ db, userId }: Session) {
  const downloadedAt = new Date().toISOString();
  // A batch is a transaction: the tables agree with each other.
  const results = await db.batch<Record<string, unknown>>([
    db.prepare("INSERT INTO downloads (id, user_id, downloaded_at) VALUES (?, ?, ?)").bind(crypto.randomUUID(), userId, downloadedAt),
    ...TABLES.map((table) =>
      // The categories go before their sub-categories, which point to them.
      db.prepare(`SELECT * FROM ${table} WHERE ${table === "users" ? "id" : "user_id"} = ?${table === "categories" ? " ORDER BY parent_id IS NOT NULL" : ""}`).bind(userId),
    ),
  ]);
  const tables = Object.fromEntries(TABLES.map((table, i) => [table, results[i + 1]!.results]));
  return { app: "guita", schemaVersion: SCHEMA_VERSION, downloadedAt, tables };
}

export async function lastDownload({ db, userId }: Session): Promise<{ last: string | null }> {
  return { last: await db.prepare("SELECT MAX(downloaded_at) AS last FROM downloads WHERE user_id = ?").bind(userId).first<string>("last") };
}

const METHODS = { account: "Mercado Pago", cash: "Efectivo", card: "Tarjeta" };
const HEADER = ["Fecha", "Detalle", "Categoría", "Sub-categoría", "Monto", "Moneda", "Cotización", "En pesos", "Medio de pago", "Tarjeta", "Cuotas", "Estado", "Frase"];

/** The expenses that count, from oldest to newest, as Excel opens them in Spanish. */
export async function expensesSheet(session: Session): Promise<string> {
  const [expenses, itsCategories, itsCards] = await Promise.all([listExpenses(session, {}), categories.list(session), cards.list(session)]);
  const names = new Map(itsCards.map(({ id, name }) => [id, name]));
  const byId = new Map(itsCategories.map((category) => [category.id, category]));
  /** The names of the category and of the sub-category, if it is in one. */
  const place = (id: string | null) => {
    const one = byId.get(id ?? "");
    const parent = byId.get(one?.parentId ?? "");
    return parent ? [parent.name, one!.name] : [one?.name, ""];
  };
  const lines = expenses.reverse().map((expense) => [
    expense.date,
    text(expense.detail),
    ...place(expense.categoryId).map(text),
    money(expense.amount?.cents),
    expense.amount?.currency ?? "",
    money(expense.rate?.cents),
    money(expense.pesosCents),
    METHODS[expense.payment.method],
    text(expense.payment.method === "card" ? names.get(expense.payment.cardId ?? "") : ""),
    String(expense.installments),
    missingOf(expense).length ? "A completar" : "",
    text(expense.phrase),
  ]);
  return `\uFEFF${[HEADER, ...lines].map((line) => line.join(";")).join("\r\n")}\r\n`;
}

const money = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2).replace(".", ","));

/** A cell of text. An apostrophe stops Excel from running as a formula what starts like one. */
function text(value: string | null | undefined): string {
  if (!value) return "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
