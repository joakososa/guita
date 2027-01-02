// What the database itself refuses, whatever the code does (docs/contracts/database.odcs.yaml, ADR-0017, ADR-0019).
// Given-When-Then. Every value is invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import owedToDebts from "../migrations/0011_owed_to_debts.sql?raw";

const NOW = "2027-01-15T12:00:00Z";
const run = (sql: string, ...values: unknown[]) => env.DB.prepare(sql).bind(...values).run();

let user: string;
let other: string;

async function givenAUser(): Promise<string> {
  const id = crypto.randomUUID();
  await run("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)", id, `${id}@example.com`, NOW);
  return id;
}

function insert(table: string, row: Record<string, unknown>) {
  const columns = Object.keys(row);
  return run(`INSERT INTO ${table} (${columns}) VALUES (${columns.map(() => "?")})`, ...Object.values(row));
}

const category = (changes: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  user_id: user,
  name: "Súper",
  name_key: "super",
  color: "#2f6fde",
  created_at: NOW,
  updated_at: NOW,
  ...changes,
});

const expense = (changes: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  user_id: user,
  phrase: "14 mil pollo",
  spent_on: "2027-01-15",
  loaded_at: NOW,
  created_at: NOW,
  updated_at: NOW,
  ...changes,
});

beforeEach(async () => {
  user = await givenAUser();
  other = await givenAUser();
});

describe("Database rules", () => {
  it("LOAD-04 an expense with nothing but its phrase and day can be kept", async () => {
    // Given a phrase the app did not understand
    // When it is saved
    // Then the database accepts it
    await expect(insert("expenses", expense())).resolves.toBeTruthy();
  });

  it("ADR-0019 no row belongs to somebody who does not exist", async () => {
    // Given an id that is not of any user
    // When a row is saved with it
    // Then it is refused
    await expect(insert("expenses", expense({ user_id: crypto.randomUUID() }))).rejects.toThrow(/FOREIGN KEY/);
  });

  it("ADR-0019 there is one user per email", async () => {
    // Given a user
    // When another one is saved with the same email
    // Then it is refused
    const row = { id: crypto.randomUUID(), email: `${user}@example.com`, created_at: NOW };
    await expect(insert("users", row)).rejects.toThrow(/UNIQUE/);
  });

  it("CAT-05 one person cannot have two categories with the same name, and two people can", async () => {
    // Given a category
    await insert("categories", category());
    // When the same name is saved again, for him and for somebody else
    // Then only the second one is accepted
    await expect(insert("categories", category())).rejects.toThrow(/UNIQUE/);
    await expect(insert("categories", category({ user_id: other }))).resolves.toBeTruthy();
  });

  it("CAT-06 Deuda is only one and cannot be archived", async () => {
    // Given the category of the debts
    await insert("categories", category({ name: "Deuda", name_key: "deuda", role: "debt" }));
    // When a second one is saved, or the first one is archived
    // Then both are refused
    await expect(insert("categories", category({ role: "debt" }))).rejects.toThrow(/UNIQUE/);
    await expect(run("UPDATE categories SET archived_at = ? WHERE user_id = ?", NOW, user)).rejects.toThrow(/CHECK/);
  });

  it("LOAD-08 a card only goes with a card payment, and there is at least one instalment", async () => {
    // Given a card
    const card = crypto.randomUUID();
    await insert("cards", { id: card, user_id: user, name: "Tarjeta inventada", name_key: "tarjeta inventada", created_at: NOW, updated_at: NOW });
    // When it is used in a card payment, in a cash one, or with no instalments
    // Then only the first one is accepted
    await expect(insert("expenses", expense({ payment_method: "card", card_id: card, installments: 3 }))).resolves.toBeTruthy();
    await expect(insert("expenses", expense({ payment_method: "cash", card_id: card }))).rejects.toThrow(/CHECK/);
    await expect(insert("expenses", expense({ installments: 0 }))).rejects.toThrow(/CHECK/);
  });

  it("USD-01 an expense in pesos has no dollar rate", async () => {
    // Given a rate
    // When it is saved in an expense in dollars and in one in pesos
    // Then the second one is refused
    const amount = { amount_cents: 2_000, rate_cents: 150_000, rate_source: "manual", rate_day: "2027-01-15", pesos_cents: 3_000_000 };
    await expect(insert("expenses", expense({ ...amount, currency: "USD" }))).resolves.toBeTruthy();
    await expect(insert("expenses", expense(amount))).rejects.toThrow(/CHECK/);
  });

  it("BUD-03, BUD-07 there is one draft at most, and one month per day, without counting the undone ones", async () => {
    // Given a month already started and a draft
    const budget = (startedOn: string, changes = {}) => ({ id: crypto.randomUUID(), user_id: user, started_on: startedOn, salary_cents: 1, created_at: NOW, updated_at: NOW, ...changes });
    await insert("budgets", budget("2027-01-04", { confirmed_at: NOW }));
    await insert("budgets", budget("2027-02-04"));
    // When another draft or another month of the same day is saved
    // Then it is refused, unless it is undone or of somebody else
    await expect(insert("budgets", budget("2027-03-04"))).rejects.toThrow(/UNIQUE/);
    await expect(insert("budgets", budget("2027-01-04", { confirmed_at: NOW }))).rejects.toThrow(/UNIQUE/);
    await expect(insert("budgets", budget("2027-01-04", { discarded_at: NOW }))).resolves.toBeTruthy();
    await expect(insert("budgets", budget("2027-02-04", { user_id: other }))).resolves.toBeTruthy();
  });

  it("BUD-05 a category has one original plan in a month, and as many adjustments as he makes", async () => {
    // Given the original plan of a category
    const [budget, one] = [crypto.randomUUID(), category()];
    await insert("categories", one);
    await insert("budgets", { id: budget, user_id: user, started_on: "2027-01-04", salary_cents: 1, created_at: NOW, updated_at: NOW });
    const estimate = (planned: number) => ({ id: crypto.randomUUID(), user_id: user, budget_id: budget, category_id: one.id, cents: 1, planned, created_at: NOW, updated_at: NOW });
    await insert("estimates", estimate(1));
    // When another original is saved, and two adjustments
    // Then only the original is refused
    await expect(insert("estimates", estimate(1))).rejects.toThrow(/UNIQUE/);
    await insert("estimates", estimate(0));
    await expect(insert("estimates", estimate(0))).resolves.toBeTruthy();
  });

  it("ADR-0021 the same word is learned in one row", async () => {
    // Given a learned word
    const id = crypto.randomUUID();
    await insert("categories", category({ id }));
    const word = { user_id: user, kind: "word", text: "pollo", category_id: id, created_at: NOW, updated_at: NOW };
    await insert("learned", { id: crypto.randomUUID(), ...word });
    // When it is saved again
    // Then it is refused: it has to update the row it has
    await expect(insert("learned", { id: crypto.randomUUID(), ...word })).rejects.toThrow(/UNIQUE/);
  });
});

describe("What he owed and was waiting to be completed", () => {
  const owed = (changes: Record<string, unknown> = {}) =>
    expense({ kind: "owed", phrase: "le debo 50 mil a Pablo", detail: "Le debo a Pablo", amount_cents: 5_000_000, currency: "ARS", spent_on: "2027-01-10", ...changes });
  const all = async (sql: string) => (await env.DB.prepare(sql).bind(user).all()).results;

  it("DEBT-04 passes to his debts once, with its person, and the expense no longer counts", async () => {
    // Given two with the same person, written in different ways, one without its amount and an expense
    for (const row of [owed(), owed({ detail: "Le debo a pablo", amount_cents: 1_000 }), owed({ detail: "Le debo a Ana", amount_cents: null }), owed({ kind: "expense", detail: "Cena" })]) await insert("expenses", row);
    // When the migration runs, and runs again
    const statements = owedToDebts.replace(/^--.*$/gm, "").split(";").map((one) => one.trim()).filter(Boolean);
    for (const _ of [1, 2]) for (const sql of statements) await run(sql);
    // Then the two are debts of his, with one Pablo, and the others stay as they were
    expect(await all("SELECT p.name, d.side, d.amount_cents, d.owed_on FROM debts d JOIN people p ON p.id = d.person_id WHERE d.user_id = ? ORDER BY d.amount_cents")).toEqual([
      { name: "Pablo", side: "his", amount_cents: 1_000, owed_on: "2027-01-10" },
      { name: "Pablo", side: "his", amount_cents: 5_000_000, owed_on: "2027-01-10" },
    ]);
    expect(await all("SELECT detail FROM expenses WHERE user_id = ? AND discarded_at IS NULL ORDER BY detail")).toEqual([{ detail: "Cena" }, { detail: "Le debo a Ana" }]);
  });
});
