// What is owed, through the API (docs/specs/debts.md, ADR-0025). What is calculated is tested in test/debts.test.ts.
// Given-When-Then. Names and amounts are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

const pesos = (amount: number) => ({ cents: amount * 100, currency: "ARS" });
let me: Person;
let out: string;
let debtCategory: string;

beforeEach(async () => {
  me = await newPerson();
  out = (await me.call("POST", "/api/categories", { name: "Salidas", color: "#2f6fde" })).body.id;
  debtCategory = (await me.call("GET", "/api/categories")).body.find(({ role }: { role: string }) => role === "debt").id;
});

const ticket = () => ({ person: "Pablo", side: "his", detail: "Entrada", amount: pesos(50_000), categoryId: out, date: "2027-01-26", dueOn: "2027-02-20" });
const add = (data: object, who = me) => who.call("POST", "/api/debts", data);
const change = (id: string, version: number, data: object, who = me) => who.call("PATCH", `/api/debts/${id}`, { version, ...data });
const spend = (amount: number, shares: object[], more: object = {}) =>
  me.call("POST", "/api/expenses", { phrase: "x", detail: "Algo", categoryId: debtCategory, amount: pesos(amount), date: "2027-02-20", loadedAt: "2027-02-20T12:00:00.000Z", shares, ...more });
const all = async (who = me) => (await who.call("GET", "/api/debts")).body;
const left = async () => (await all()).items.map(({ side, detail, leftCents }: { side: string; detail: string; leftCents: number }) => [side, detail, leftCents / 100]);

describe("What is owed", () => {
  it("DEBT-01, DEBT-04 he records what he owes, and it is not an expense", async () => {
    // Given nothing. When he records a ticket that Pablo paid
    const res = await add(ticket());
    // Then it is in his debts, with its category and its date, and no expense was added
    expect(res).toMatchObject({ status: 201, body: { side: "his", detail: "Entrada", amount: pesos(50_000), categoryId: out, date: "2027-01-26", dueOn: "2027-02-20", version: 1 } });
    expect(await left()).toEqual([["his", "Entrada", 50_000]]);
    expect((await me.call("GET", "/api/expenses?month=2027-01")).body).toEqual([]);
  });

  it("DEBT-02, DEBT-08 what they owe him from before goes down when it comes back", async () => {
    // Given $40.000 that Juan owes since October
    await add({ person: "Juan", side: "theirs", amount: pesos(40_000), date: "2026-10-01" });
    // When he gives back a part
    await spend(-15_000, [{ person: "Juan", cents: -1_500_000, settles: true }]);
    // Then the rest is left
    expect(await left()).toEqual([["theirs", null, 25_000]]);
  });

  it("DEBT-04 Deuda as the category is the same as none, and only what he owes has one", async () => {
    expect((await add({ ...ticket(), categoryId: debtCategory })).body.categoryId).toBeNull();
    expect((await add({ ...ticket(), side: "theirs" })).status).toBe(400);
  });

  it("DEBT-05, DEBT-06 a payment can choose its debt", async () => {
    // Given two debts with Pablo
    await add({ ...ticket(), detail: "Vieja", date: "2027-01-01", dueOn: null });
    const { id, personId } = (await add(ticket())).body;
    // When he pays the newest one
    const paid = await spend(50_000, [{ personId, cents: 5_000_000, settles: true, debtId: id }]);
    // Then the old one is left
    expect(paid.status).toBe(201);
    expect(await left()).toEqual([["his", "Vieja", 50_000], ["his", "Entrada", 0]]);
    // And a debt of another person, of the other side or that is not being paid is refused
    const pays = { cents: 5_000_000, settles: true, debtId: id };
    expect((await spend(50_000, [{ ...pays, person: "Caro" }])).status).toBe(400);
    expect((await spend(-50_000, [{ ...pays, personId, cents: -5_000_000 }])).status).toBe(400);
    expect((await spend(50_000, [{ ...pays, personId, settles: false }])).status).toBe(400);
  });

  it("DEBT-07 what he bought with the card of Ana is there too", async () => {
    // Given $60.000 in 3 instalments with her card
    const dates = { from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: null };
    const card = (await me.call("POST", "/api/cards", { name: "Verde", owner: "Ana", dates })).body;
    await spend(60_000, [], { categoryId: out, date: "2027-01-10", payment: { method: "card", cardId: card.id }, installments: 3 });
    expect((await all()).items).toMatchObject([{ from: "card", id: card.id, personId: card.ownerId, side: "his", leftCents: 6_000_000 }]);
    // When he marks the first payment
    await me.call("POST", "/api/payments", { cardId: card.id, month: "2027-01", currency: "ARS", paidOn: "2027-02-05" });
    // Then $40.000 are left
    expect((await all()).items).toMatchObject([{ leftCents: 4_000_000 }]);
  });

  it("DEBT-01 he corrects it, discards it and brings it back", async () => {
    const { id } = (await add(ticket())).body;
    expect((await change(id, 1, { amount: pesos(45_000), dueOn: null, person: "Caro", categoryId: null })).body).toMatchObject({ amount: pesos(45_000), dueOn: null, categoryId: null, detail: "Entrada" });
    await change(id, 2, { discarded: true });
    expect(await all()).toEqual({ debts: [], items: [] });
    expect((await change(id, 3, { discarded: false })).body).toMatchObject({ discardedAt: null, version: 4 });
    expect(await left()).toEqual([["his", "Entrada", 45_000]]);
  });

  it.each([
    ["nobody", { person: undefined }],
    ["no side", { side: "ours" }],
    ["nothing", { amount: pesos(0) }],
    ["a negative amount", { amount: pesos(-5) }],
    ["a day that does not exist", { date: "2027-02-30" }],
    ["a date before it began", { dueOn: "2027-01-25" }],
    ["a category that does not exist", { categoryId: crypto.randomUUID() }],
  ])("DEBT-01 refuses %s, and adds nobody", async (_, more) => {
    expect((await add({ ...ticket(), ...more })).status).toBe(400);
    expect((await me.call("GET", "/api/people")).body).toEqual([]);
  });

  it("ADR-0005, ADR-0006, ADR-0007 repeated, out of date, and recorded", async () => {
    // Given one sent twice
    const id = crypto.randomUUID();
    expect([(await add({ id, ...ticket() })).status, (await add({ id, ...ticket() })).status]).toEqual([201, 200]);
    expect((await add({ id, ...ticket(), amount: pesos(1) })).status).toBe(409);
    // When it changes, a change on the old version is refused
    await change(id, 1, { detail: "Recital" });
    expect(await change(id, 1, { detail: "Otra" })).toMatchObject({ status: 409, body: { current: { detail: "Recital", version: 2 } } });
    await change(id, 2, { discarded: true });
    // Then each change was recorded
    const { results } = await env.DB.prepare("SELECT operation FROM audit_log WHERE entity = 'debts' AND entity_id = ? ORDER BY rowid").bind(id).all();
    expect(results.map(({ operation }) => operation)).toEqual(["create", "update", "delete"]);
  });

  it("USER-01, ADR-0019 nobody sees or changes the debts of somebody else", async () => {
    const { id } = (await add(ticket())).body;
    const other = await newPerson();
    expect(await all(other)).toEqual({ debts: [], items: [] });
    expect((await change(id, 1, { discarded: true }, other)).status).toBe(404);
  });
});
