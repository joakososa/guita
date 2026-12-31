// The other incomes of a month and what was left of it, through the API (docs/specs/budget.md, ADR-0023).
// Given-When-Then. Names and amounts are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

interface Budget {
  id: string;
  version: number;
  confirmedAt: string | null;
  leftToShareCents: number;
  leftOverCents: number;
  previousLeftOverCents: number | null;
  incomes: { id: string; kind: string; cents: number; date: string; detail: string | null; version: number }[];
}

const pesos = (amount: number) => amount * 100;
let me: Person;
let market: string;

beforeEach(async () => {
  me = await newPerson();
  market = (await me.call("POST", "/api/categories", { name: "Súper", color: "#2f6fde" })).body.id;
});

async function ok(answer: ReturnType<Person["call"]>): Promise<Budget> {
  const res = await answer;
  expect([200, 201], res.text).toContain(res.status);
  return res.body;
}
const paid = (startedOn: string, more: object = {}) => ok(me.call("POST", "/api/budgets", { startedOn, salaryCents: pesos(1_000_000), ...more }));
const start = (one: Budget) => ok(me.call("PATCH", `/api/budgets/${one.id}`, { version: one.version, confirmed: true }));
const add = (one: Budget, more: object = {}) =>
  me.call("POST", `/api/budgets/${one.id}/incomes`, { cents: pesos(500_000), date: "2026-12-18", detail: "Aguinaldo", ...more });
const change = ({ id, version }: Budget["incomes"][number], changes: object) => me.call("PATCH", `/api/incomes/${id}`, { version, ...changes });
const spend = (amount: number, date: string) =>
  ok(me.call("POST", "/api/expenses", { phrase: "", detail: "Algo", categoryId: market, date, amount: { cents: pesos(amount), currency: "ARS" }, loadedAt: `${date}T12:00:00.000Z` }));

describe("Another income in the month", () => {
  it("BUD-18 it raises what is left to share out, without closing the month", async () => {
    // Given December, already started, with $200.000 of savings
    const december = await start(await paid("2026-12-04", { savingsCents: pesos(200_000) }));
    expect(december).toMatchObject({ leftToShareCents: pesos(800_000), incomes: [] });
    // When he is paid the bonus
    const after = await ok(add(december));
    // Then there is that much more to share out, in the same month
    expect(after).toMatchObject({ id: december.id, leftToShareCents: pesos(1_300_000), incomes: [{ kind: "other", cents: pesos(500_000), date: "2026-12-18", detail: "Aguinaldo" }] });
    expect((await me.call("GET", "/api/budgets")).body).toHaveLength(1);
  });

  it("BUD-01, BUD-18 the salary of the month stays apart, so the next one can propose it", async () => {
    const december = await start(await paid("2026-12-04"));
    await ok(add(december));
    expect((await me.call("GET", "/api/budgets")).body[0].salaryCents).toBe(pesos(1_000_000));
  });

  it("BUD-03, BUD-18 with another income, a draft that was below zero can start", async () => {
    // Given a draft with more savings than salary
    const january = await paid("2027-01-04", { savingsCents: pesos(1_200_000) });
    expect((await me.call("PATCH", `/api/budgets/${january.id}`, { version: 1, confirmed: true })).status).toBe(400);
    // When he adds what covers it
    await ok(add(january));
    // Then it starts
    expect((await start(january)).leftToShareCents).toBe(pesos(300_000));
  });

  it("BUD-18 it can be corrected, taken out and put back", async () => {
    // Given an income
    const december = await start(await paid("2026-12-04"));
    let { incomes } = await ok(add(december));
    // When he corrects it
    ({ incomes } = await ok(change(incomes[0]!, { cents: pesos(450_000), detail: null, date: "2026-12-19" })));
    expect(incomes).toMatchObject([{ cents: pesos(450_000), detail: null, date: "2026-12-19", version: 2 }]);
    // Then taking it out stops counting it, and putting it back counts it again
    expect(await ok(change(incomes[0]!, { discarded: true }))).toMatchObject({ incomes: [], leftToShareCents: pesos(1_000_000) });
    expect(await ok(change({ ...incomes[0]!, version: 3 }, { discarded: false }))).toMatchObject({ leftToShareCents: pesos(1_450_000) });
    // And everything was recorded
    const { results } = await env.DB.prepare("SELECT operation FROM audit_log WHERE entity_id = ? ORDER BY id").bind(incomes[0]!.id).all<{ operation: string }>();
    expect(results.map(({ operation }) => operation)).toEqual(["create", "update", "delete", "update"]);
  });

  it("BUD-18 sending it again does not repeat it, and an old version is refused", async () => {
    const december = await start(await paid("2026-12-04"));
    const id = crypto.randomUUID();
    expect((await add(december, { id })).status).toBe(201);
    expect(await add(december, { id })).toMatchObject({ status: 200, body: { incomes: [{ id }] } });
    expect((await add(december, { id, cents: 1 })).status).toBe(400);
    const { incomes } = await ok(me.call("GET", `/api/budgets/${december.id}`));
    await ok(change(incomes[0]!, { cents: 7 }));
    expect(await change(incomes[0]!, { cents: 8 })).toMatchObject({ status: 409, body: { current: { incomes: [{ cents: 7 }] } } });
  });

  it("BUD-18 a month that ended takes no more incomes, and the ones it has can be corrected", async () => {
    const december = await start(await paid("2026-12-04"));
    const { incomes } = await ok(add(december));
    await start(await paid("2027-01-04"));
    expect((await add(december)).status).toBe(400);
    expect((await change(incomes[0]!, { cents: 7 })).status).toBe(200);
  });

  it.each([{ cents: 0 }, { cents: -5 }, { cents: 1.5 }, { date: "2026-13-01" }, { detail: 5 }, { kind: "salary" }, { id: "x" }])("BUD-18 an income with %j is refused", async (wrong) => {
    expect((await add(await paid("2026-12-04"), wrong)).status).toBe(400);
  });

  it("ADR-0019 nobody adds to somebody else's month nor changes their incomes", async () => {
    const december = await paid("2026-12-04");
    const { incomes } = await ok(add(december));
    const other = await newPerson();
    expect((await other.call("POST", `/api/budgets/${december.id}/incomes`, { cents: 1, date: "2026-12-18" })).status).toBe(404);
    expect((await other.call("PATCH", `/api/incomes/${incomes[0]!.id}`, { version: 1, cents: 1 })).status).toBe(404);
  });
});

describe("What was left of the month", () => {
  it("BUD-19 the new month says how much was left, and adds it only if he wants", async () => {
    // Given December with the bonus, $300.000 of savings and $1.000.000 spent
    const december = await start(await paid("2026-12-04", { savingsCents: pesos(300_000) }));
    await ok(add(december));
    await spend(1_000_000, "2026-12-20");
    await spend(40_000, "2027-01-05");
    // When he starts building January
    let january = await paid("2027-01-04");
    // Then it says $200.000, without what he spent since, and it is not in what there is to share out
    expect(january).toMatchObject({ previousLeftOverCents: pesos(200_000), incomes: [] });
    const before = january.leftToShareCents;
    // And when he adds it, it is, once
    const leftOver = { kind: "left_over", cents: pesos(200_000), date: "2027-01-04", detail: null };
    january = await ok(add(january, leftOver));
    expect(january).toMatchObject({ leftToShareCents: before + pesos(200_000), leftOverCents: pesos(1_160_000) });
    expect((await add(january, leftOver)).status).toBe(400);
  });

  it("BUD-19 the first month has nothing before it", async () => {
    expect((await paid("2027-01-04")).previousLeftOverCents).toBeNull();
  });
});

describe("What is paid all at once", () => {
  it("BUD-16 the pace of a category can be turned off and on", async () => {
    // Given a new category, which has a pace
    const all = async () => (await me.call("GET", "/api/categories")).body as { id: string; paced: boolean; version: number }[];
    const rent = (await me.call("POST", "/api/categories", { name: "Alquiler", color: "#2f6fde" })).body;
    expect(rent.paced).toBe(true);
    // When he turns it off
    const off = await me.call("PATCH", `/api/categories/${rent.id}`, { version: 1, paced: false });
    // Then it stays off, also when something else changes
    expect(off).toMatchObject({ status: 200, body: { paced: false } });
    await me.call("PATCH", `/api/categories/${rent.id}`, { version: 2, name: "Alquiler y expensas" });
    expect((await all()).find(({ id }) => id === rent.id)).toMatchObject({ paced: false, version: 3 });
    expect((await me.call("PATCH", `/api/categories/${rent.id}`, { version: 3, paced: "no" })).status).toBe(400);
  });
});
