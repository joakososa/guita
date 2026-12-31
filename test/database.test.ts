// What the database itself refuses, whatever the code does (docs/contracts/database.odcs.yaml, ADR-0017, ADR-0019).
// Given-When-Then. Every value is invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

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
