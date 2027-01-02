// Expenses through the API, and what the app learns from them (docs/specs/loading.md, expenses.md, learning.md,
// dollars.md). Given-When-Then. Every phrase and amount is invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { missingOf } from "../web/rules/expense.js";
import { newPerson, type Person } from "./helpers";

let me: Person;
let amigos: string;
let super_: string;
let card: string;

const add = async (path: string, body: object, who = me) => {
  const res = await who.call("POST", path, body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const data = (changes: object = {}) => ({
  id: crypto.randomUUID(),
  phrase: "14 mil pollo con papas",
  detail: "Pollo con papas",
  amount: { cents: 1_400_000, currency: "ARS" },
  categoryId: amigos,
  date: "2027-01-15",
  loadedAt: "2027-01-15T23:30:00.000Z",
  ...changes,
});
const save = (changes?: object) => add("/api/expenses", data(changes));
const change = (one: { id: string; version: number }, changes: object) =>
  me.call("PATCH", `/api/expenses/${one.id}`, { version: one.version, ...changes });
const list = async (query: string) => (await me.call("GET", `/api/expenses?${query}`)).body as { id: string }[];
const ids = async (query: string) => (await list(query)).map(({ id }) => id);

beforeEach(async () => {
  me = await newPerson();
  amigos = (await add("/api/categories", { name: "Amigos", color: "#112233" })).id;
  super_ = (await add("/api/categories", { name: "Súper", color: "#445566" })).id;
  card = (await add("/api/cards", { name: "Tarjeta inventada" })).id;
});

describe("Saving an expense", () => {
  it("LOAD-03 it keeps all the data, the phrase and when it was loaded", async () => {
    // Given a card purchase in three instalments, loaded without connection an hour before
    const body = data({ payment: { method: "card", cardId: card }, installments: 3, loadedAt: "2027-01-15T22:30:00.000Z" });
    // When it is saved
    const saved = await add("/api/expenses", body);
    // Then the month has it with everything
    expect(await list("month=2027-01")).toEqual([saved]);
    expect(saved).toEqual({
      ...body,
      kind: "expense",
      rate: null,
      fromMonth: null, shares: [],
      pesosCents: 1_400_000,
      createdAt: saved.createdAt,
      updatedAt: saved.createdAt,
      version: 1,
      discardedAt: null,
    });
  });

  it("LOAD-07 sending it again does not duplicate it, even if it changed in between", async () => {
    // Given an expense whose answer was lost, and that was already corrected on another device
    const body = data();
    const saved = await add("/api/expenses", body);
    const corrected = (await change(saved, { detail: "Pollo" })).body;
    // When the phone sends it again
    const again = await me.call("POST", "/api/expenses", body);
    // Then there is one, with the correction
    expect(again).toMatchObject({ status: 200, body: corrected });
    expect(await list("month=2027-01")).toEqual([corrected]);
  });

  it("LOAD-08 it keeps the card and the instalments; what is not with a card has neither", async () => {
    // Given a purchase in instalments
    const saved = await save({ payment: { method: "card", cardId: card }, installments: 6 });
    // When he corrects that it was in cash
    const res = await change(saved, { payment: { method: "cash" } });
    // Then neither the card nor the instalments stay
    expect(saved).toMatchObject({ payment: { method: "card", cardId: card }, installments: 6 });
    expect(res.body).toMatchObject({ payment: { method: "cash" }, installments: 1 });
  });

  it("USD-01 in dollars it keeps the amount, the rate and its value in pesos", async () => {
    // Given 12,99 dollars at $1.515,50
    const rate = { cents: 151_550, source: "bancor", day: "2027-01-14" };
    // When it is saved
    const saved = await save({ amount: { cents: 1_299, currency: "USD" }, rate });
    // Then it is worth $19.686,35 (19.686,345 rounded)
    expect(saved).toMatchObject({ amount: { cents: 1_299, currency: "USD" }, rate, pesosCents: 1_968_635 });
  });

  it("USD-04 changing the rate by hand changes its value, and passing it to pesos leaves no rate", async () => {
    // Given 20 dollars
    const saved = await save({ amount: { cents: 2_000, currency: "USD" }, rate: { cents: 150_000, source: "ciudad", day: "2027-01-15" } });
    // When he sets the rate by hand, and then corrects that they were pesos
    const byHand = (await change(saved, { rate: { cents: 160_000, source: "manual", day: "2027-01-15" } })).body;
    const inPesos = (await change(byHand, { amount: { cents: 2_000, currency: "ARS" } })).body;
    // Then its value follows
    expect(byHand.pesosCents).toBe(3_200_000);
    expect(inPesos).toMatchObject({ rate: null, pesosCents: 2_000 });
  });

  it.each([
    ["no phrase", { phrase: undefined }],
    ["a phrase that is too long", { phrase: "x".repeat(501) }],
    ["no date", { date: undefined }],
    ["a day that does not exist", { date: "2027-02-30" }],
    ["a date with an hour", { date: "2027-01-15T10:00:00Z" }],
    ["no load time", { loadedAt: undefined }],
    ["a load time that is not a date", { loadedAt: "ayer" }],
    ["an amount in floating point", { amount: { cents: 14.5, currency: "ARS" } }],
    ["an amount of zero", { amount: { cents: 0, currency: "ARS" } }],
    ["an enormous amount", { amount: { cents: 1e15, currency: "ARS" } }],
    ["another currency", { amount: { cents: 100, currency: "EUR" } }],
    ["a rate of zero", { amount: { cents: 100, currency: "USD" }, rate: { cents: 0, source: "manual", day: "2027-01-15" } }],
    ["a rate from nowhere", { amount: { cents: 100, currency: "USD" }, rate: { cents: 100, source: "blue", day: "2027-01-15" } }],
    ["a detail that is not a text", { detail: 7 }],
    ["a payment method that does not exist", { payment: { method: "cheque" } }],
    ["no instalments", { payment: { method: "card" }, installments: 0 }],
    ["a kind that does not exist", { kind: "income" }],
    ["a category that does not exist", { categoryId: crypto.randomUUID() }],
    ["a card that does not exist", { payment: { method: "card", cardId: crypto.randomUUID() } }],
  ])("refuses %s, when saving and when changing", async (_, wrong) => {
    // Given a saved expense
    const saved = await save();
    // When wrong data arrives, in a new one or in a change
    const added = await me.call("POST", "/api/expenses", data(wrong));
    const changed = await change(saved, wrong);
    // Then nothing is saved
    expect(added.status).toBe(400);
    expect(changed.status).toBe(400);
    expect(await list("month=2027-01")).toEqual([saved]);
  });
});

describe("Expenses to complete", () => {
  it("LOAD-04 what the app did not understand is kept, and LOAD-05 leaves the list when it is completed", async () => {
    // Given a phrase without amount or category
    const saved = await save({ phrase: "pollo", detail: "Pollo", amount: null, categoryId: null });
    expect(saved).toMatchObject({ phrase: "pollo", amount: null, pesosCents: null, categoryId: null });
    expect(await ids("state=to_complete")).toEqual([saved.id]);
    // When he completes it, one datum at a time
    const half = (await change(saved, { amount: { cents: 500_000, currency: "ARS" } })).body;
    expect(await ids("state=to_complete")).toEqual([saved.id]);
    await change(half, { categoryId: super_ });
    // Then it is no longer to complete, and it stays in its month
    expect(await ids("state=to_complete")).toEqual([]);
    expect(await ids("month=2027-01")).toEqual([saved.id]);
  });

  it("LOAD-04 the list and the rule of the phone agree in every combination of what may be missing", async () => {
    // Given the 192 combinations of what an expense may have or not
    const now = "2027-01-15T12:00:00.000Z";
    const userId = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(me.email).first<string>("id");
    const inserts = [];
    for (const kind of ["expense", "owed"])
      for (const detail of [null, "Pollo"])
        for (const category of [null, amigos])
          for (const [amount, currency, rate] of [[null, "ARS", null], [100, "ARS", null], [100, "USD", null], [100, "USD", 150_000]] as const)
            for (const [method, cardId] of [["account", null], ["card", null], ["card", card]] as const)
              for (const discarded of [null, now])
                inserts.push(
                  env.DB.prepare(
                    `INSERT INTO expenses (id, user_id, kind, phrase, detail, amount_cents, currency, rate_cents, rate_source, rate_day,
                       pesos_cents, category_id, spent_on, payment_method, card_id, loaded_at, created_at, updated_at, discarded_at)
                     VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, '2027-01-15', ?, ?, ?, ?, ?, ?)`,
                  ).bind(crypto.randomUUID(), userId, kind, detail, amount, currency, rate, rate && "manual", rate && "2027-01-15",
                    amount && (currency === "ARS" ? amount : rate && 150_000), category, method, cardId, now, now, now, discarded),
                );
    await env.DB.batch(inserts);
    // When the ones to complete are asked for
    const toComplete = await ids("state=to_complete");
    // Then they are the ones where the shared rule says that something is missing
    const month = (await list("month=2027-01")) as unknown as (Parameters<typeof missingOf>[0] & { id: string })[];
    const expected = month.filter((expense) => missingOf(expense).length > 0).map(({ id }) => id);
    expect(inserts).toHaveLength(192);
    expect(month).toHaveLength(96);
    expect(toComplete.sort()).toEqual(expected.sort());
  });
});

describe("Changing, discarding and restoring", () => {
  it("MOV-01 he changes any datum, of any month, and the rest stays", async () => {
    // Given an expense of a past month
    const saved = await save({ date: "2025-03-04" });
    // When he changes its date and its category
    const res = await change(saved, { date: "2025-04-01", categoryId: super_ });
    // Then it moves to that month
    expect(res.body).toEqual({ ...saved, date: "2025-04-01", categoryId: super_, version: 2, updatedAt: res.body.updatedAt });
    expect(await ids("month=2025-03")).toEqual([]);
    expect(await ids("month=2025-04")).toEqual([saved.id]);
  });

  it("MOV-02 a discarded one goes to its list and comes back just as it was", async () => {
    // Given an expense
    const saved = await save();
    // When he discards it
    const discarded = (await change(saved, { discarded: true })).body;
    // Then it is only among the discarded ones
    expect([await ids("month=2027-01"), await ids("state=to_complete"), await ids("state=discarded")]).toEqual([[], [], [saved.id]]);
    // And when he restores it, it is as it was
    const restored = (await change(discarded, { discarded: false })).body;
    expect(restored).toEqual({ ...saved, version: 3, updatedAt: restored.updatedAt });
    expect(await ids("state=discarded")).toEqual([]);
  });

  it("LOAD-06 after undoing, the corrected phrase can be saved on the same expense", async () => {
    // Given an expense he undid
    const saved = await save();
    const undone = (await change(saved, { discarded: true })).body;
    // When he corrects it and saves
    const res = await change(undone, { discarded: false, phrase: "15 mil pollo", amount: { cents: 1_500_000, currency: "ARS" } });
    // Then there is one expense, with its new phrase, and nothing among the discarded ones
    expect(res.body).toMatchObject({ id: saved.id, phrase: "15 mil pollo", pesosCents: 1_500_000, discardedAt: null });
    expect(await ids("state=discarded")).toEqual([]);
  });

  it("MOV-03 there is no way to delete one", async () => {
    // Given an expense
    const saved = await save();
    // When something asks to delete it
    // Then there is no such route
    expect((await me.call("DELETE", `/api/expenses/${saved.id}`)).status).toBe(404);
  });

  it("MOV-04 it is not overwritten if it changed somewhere else", async () => {
    // Given an expense that changed on another device
    const saved = await save();
    const now = (await change(saved, { detail: "Pollo al horno" })).body;
    // When a change based on what was there before arrives
    const res = await change(saved, { detail: "Pollo frito", categoryId: super_ });
    // Then it is refused, showing how it is now, and nothing is learned from it
    expect(res).toMatchObject({ status: 409, body: { current: now } });
    expect((await learned()).map(({ text }) => text)).not.toContain("pollo frito");
  });

  it("ADR-0006 every change is recorded with how it was and how it is", async () => {
    // Given an expense
    const saved = await save();
    // When it is changed and discarded
    const changed = (await change(saved, { detail: "Pollo" })).body;
    const discarded = (await change(changed, { discarded: true })).body;
    // Then the record has the three steps
    const { results } = await env.DB.prepare("SELECT operation, before_json, after_json FROM audit_log WHERE entity = 'expenses' AND entity_id = ? ORDER BY id").bind(saved.id).all<Record<string, string>>();
    expect(results.map((row) => [row.operation, JSON.parse(row.before_json!), JSON.parse(row.after_json!)])).toEqual([
      ["create", null, saved],
      ["update", saved, changed],
      ["delete", changed, discarded],
    ]);
  });

  it("ADR-0019 nobody sees, changes or uses what belongs to somebody else", async () => {
    // Given an expense of mine
    const saved = await save();
    const other = await newPerson();
    // When another person lists, changes it, reuses its id, or uses my category or my card
    const month = await other.call("GET", "/api/expenses?month=2027-01");
    const changed = await other.call("PATCH", `/api/expenses/${saved.id}`, { version: 1, detail: "x" });
    const reused = await other.call("POST", "/api/expenses", data({ id: saved.id, categoryId: null }));
    const category = await other.call("POST", "/api/expenses", data());
    const withCard = await other.call("POST", "/api/expenses", data({ categoryId: null, payment: { method: "card", cardId: card } }));
    // Then nothing works, and mine stays the same
    expect(month.body).toEqual([]);
    expect([changed, reused, category, withCard].map(({ status }) => status)).toEqual([404, 400, 400, 400]);
    expect(await list("month=2027-01")).toEqual([saved]);
  });
});

describe("Listing", () => {
  it("DAY-01 from newest to oldest, by day and then by when they were loaded", async () => {
    // Given three expenses loaded in another order
    const first = await save({ date: "2027-01-10", loadedAt: "2027-01-20T10:00:00.000Z" });
    const last = await save({ date: "2027-01-15", loadedAt: "2027-01-15T20:00:00.000Z" });
    const middle = await save({ date: "2027-01-15", loadedAt: "2027-01-15T10:00:00.000Z" });
    // When the month is listed
    // Then the newest goes first
    expect(await ids("month=2027-01")).toEqual([last.id, middle.id, first.id]);
  });

  it("DAY-05 the first and the last day are of that month and of no other", async () => {
    // Given expenses at both ends of February
    const inside = [await save({ date: "2028-02-29" }), await save({ date: "2028-02-01" })];
    await save({ date: "2028-01-31" });
    await save({ date: "2028-03-01" });
    // When February is listed
    // Then only the two of February are there
    expect(await ids("month=2028-02")).toEqual(inside.map(({ id }) => id));
  });

  it.each(["", "month=2027-13", "month=enero", "state=all", "month=2027-01&state=discarded"])("refuses the query '%s'", async (query) => {
    // Given a query that says nothing clear
    // When it is asked
    // Then it is refused
    expect((await me.call("GET", `/api/expenses?${query}`)).status).toBe(400);
  });
});

interface LearnedRow {
  kind: string;
  text: string;
  category_id: string;
  ambiguous: number;
}
async function learned(): Promise<LearnedRow[]> {
  const { results } = await env.DB.prepare(
    `SELECT kind, text, category_id, ambiguous FROM learned
     WHERE user_id = (SELECT id FROM users WHERE email = ?) AND forgotten_at IS NULL ORDER BY kind, text`,
  )
    .bind(me.email)
    .all<LearnedRow>();
  return results;
}
const word = async (text: string) => (await learned()).find((row) => row.kind === "word" && row.text === text);

describe("What the app learns", () => {
  it("LRN-01 from the detail and its words, without the linking ones", async () => {
    // Given nothing learned
    // When an expense is saved
    await save({ detail: "Pollo con papas" });
    // Then the detail and its words point to its category
    expect(await learned()).toEqual([
      { kind: "phrase", text: "pollo con papas", category_id: amigos, ambiguous: 0 },
      { kind: "word", text: "papas", category_id: amigos, ambiguous: 0 },
      { kind: "word", text: "pollo", category_id: amigos, ambiguous: 0 },
    ]);
  });

  it("LRN-02 a word in two categories is no longer used alone, and it stays that way", async () => {
    // Given pollo in Amigos
    await save({ detail: "Pollo con papas" });
    // When another expense with pollo goes to Súper, and later one more
    await save({ detail: "Pollo al horno", categoryId: super_ });
    expect(await word("pollo")).toMatchObject({ ambiguous: 1 });
    await save({ detail: "Pollo frito", categoryId: super_ });
    // Then pollo is ambiguous, and the rest is not
    expect((await learned()).filter((row) => row.ambiguous).map(({ text }) => text)).toEqual(["pollo"]);
    expect((await learned()).find((row) => row.text === "pollo con papas")?.category_id).toBe(amigos);
  });

  it("LRN-03 correcting the category of an expense changes what was learned, without leaving its words ambiguous", async () => {
    // Given an expense saved in the wrong category
    const saved = await save({ detail: "Milanesas", categoryId: amigos });
    // When he corrects it
    await change(saved, { categoryId: super_ });
    // Then the last one counts, for the detail and for the word
    expect(await learned()).toEqual([
      { kind: "phrase", text: "milanesas", category_id: super_, ambiguous: 0 },
      { kind: "word", text: "milanesas", category_id: super_, ambiguous: 0 },
    ]);
  });

  it("LRN-03 also if he undid it and loaded it again with the right one", async () => {
    // Given an expense he undid because of its category
    const saved = await save({ detail: "Milanesas", categoryId: amigos });
    await change(saved, { discarded: true });
    // When he loads it again with the right one
    await save({ detail: "Milanesas", categoryId: super_ });
    // Then the word is not ambiguous
    expect(await word("milanesas")).toMatchObject({ category_id: super_, ambiguous: 0 });
  });

  it("ADR-0021 loading the same again adds no rows, and changing something else teaches nothing", async () => {
    // Given what one expense taught
    const saved = await save();
    const before = await learned();
    // When the same is loaded twenty times, and the date of the first one changes
    for (let i = 0; i < 20; i++) await save();
    await change(saved, { date: "2027-01-14" });
    // Then nothing was added
    expect(await learned()).toEqual(before);
  });

  it("LRN-01 nothing is learned from a debt nor from what has no category", async () => {
    // Given the category of the debts, whose detail is a person
    const debt = ((await me.call("GET", "/api/categories")).body as { id: string; role: string }[]).find(({ role }) => role === "debt")!.id;
    // When a loan and an expense without category are saved
    await save({ detail: "Préstamo a Persona", categoryId: debt });
    await save({ detail: "Algo raro", categoryId: null });
    // And what pays a debt of another category (DEBT-04)
    await save({ detail: "Le pagué a Persona", shares: [{ person: "Persona", cents: 1_400_000, settles: true }] });
    // Then nothing is learned: "cena con Persona" is not a debt
    expect(await learned()).toEqual([]);
  });

  it("ADR-0019 each person teaches only their own app", async () => {
    // Given another person who also has Amigos
    const other = await newPerson();
    const theirs = (await add("/api/categories", { name: "Amigos", color: "#112233" }, other)).id;
    // When they save an expense
    await add("/api/expenses", data({ categoryId: theirs }), other);
    // Then I learn nothing
    expect(await learned()).toEqual([]);
  });
});
