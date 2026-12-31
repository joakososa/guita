// What he pays, the charges, his rules and the cards inside the budget, through the API (docs/specs/credit.md,
// docs/specs/budget.md, ADR-0024). Given-When-Then. Names and amounts are invented.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newPerson, type Person } from "./helpers";

const pesos = (amount: number) => amount * 100;
let me: Person;
let clothes: string;
let home: string;
let card: string;

const ok = async (answer: ReturnType<Person["call"]>) => {
  const res = await answer;
  expect([200, 201], res.text).toContain(res.status);
  return res.body;
};
const at = (day: string) => vi.setSystemTime(new Date(`${day}T15:00:00Z`));
const buy = (detail: string, date: string, amount: number, installments = 1, more: object = {}) =>
  ok(me.call("POST", "/api/expenses", {
    ...{ phrase: detail, detail, categoryId: clothes, date, loadedAt: `${date}T12:00:00.000Z`, installments },
    ...{ amount: { cents: pesos(amount), currency: "ARS" }, payment: { method: "card", cardId: card }, ...more },
  }));
const inDollars = (dollars: number) => ({ amount: { cents: dollars * 100, currency: "USD" }, rate: { cents: pesos(1500), source: "manual", day: "2027-01-10" } });
const addRent = () =>
  ok(me.call("POST", "/api/recurring", { detail: "Alquiler", categoryId: home, payment: { method: "account" }, currency: "ARS", day: 10, fromMonth: "2027-01", cents: pesos(300_000) }));
const list = () => ok(me.call("GET", "/api/payments"));
const due = async (dueOn: string) => (await list()).find((one: { dueOn: string }) => one.dueOn === dueOn);
const pay = (data: object) => me.call("POST", "/api/payments", { month: "2027-01", currency: "ARS", paidOn: "2027-02-05", ...data });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-12");
  me = await newPerson();
  clothes = (await ok(me.call("POST", "/api/categories", { name: "Ropa", color: "#2f6fde" }))).id;
  home = (await ok(me.call("POST", "/api/categories", { name: "Casa", color: "#112233" }))).id;
  card = (await ok(me.call("POST", "/api/cards", { name: "Azul", dates: { from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: 28 } }))).id;
});
afterEach(() => void vi.useRealTimers());

describe("What he has to pay", () => {
  it("VIEW-05, CRED-01 his purchases, instalments and what repeats, by due date", async () => {
    // Given headphones in 3 instalments and a rent. When he looks at what is due. Then each one is on its day
    await buy("Auriculares", "2027-01-10", 90_000, 3);
    await addRent();
    const all = await list();
    expect(all.slice(0, 4).map((one: { dueOn: string; pesosCents: number }) => [one.dueOn, one.pesosCents])).toEqual([
      ["2027-01-10", pesos(300_000)],
      ["2027-02-05", pesos(30_000)],
      ["2027-02-10", pesos(300_000)],
      ["2027-03-05", pesos(30_000)],
    ]);
    // And what repeats goes a year ahead
    expect(all.at(-1).dueOn).toBe("2028-01-10");
  });

  it("CRED-08 he marks one as paid, corrects the day, undoes it and marks it again", async () => {
    await buy("Campera", "2027-01-10", 60_000);
    // When he pays it
    const mark = await ok(pay({ cardId: card }));
    expect(await due("2027-02-05")).toMatchObject({ paidOn: "2027-02-05", mark: { id: mark.id, version: 1 } });
    // Then he can correct the day, and undo it
    await ok(me.call("PATCH", `/api/payments/${mark.id}`, { version: 1, paidOn: "2027-02-04" }));
    expect(await due("2027-02-05")).toMatchObject({ paidOn: "2027-02-04", mark: { version: 2 } });
    await ok(me.call("PATCH", `/api/payments/${mark.id}`, { version: 2, discarded: true }));
    expect(await due("2027-02-05")).toMatchObject({ paidOn: null, mark: null });
    // And another mark can take its place, so the first one cannot come back
    await ok(pay({ cardId: card }));
    expect((await me.call("PATCH", `/api/payments/${mark.id}`, { version: 3, discarded: false })).status).toBe(409);
  });

  it("CRED-04, CRED-15 the dollars are another payment, and what they cost is shared out", async () => {
    // Given US$ 10 and US$ 30. When he pays the 40 for $62.000. Then each one has its part, and the pesos are still to pay
    await buy("Música", "2027-01-10", 0, 1, inDollars(10));
    await buy("Juego", "2027-01-11", 0, 1, inDollars(30));
    await buy("Campera", "2027-01-11", 60_000);
    await ok(pay({ cardId: card, currency: "USD", paidOn: "2027-01-28", pesosCents: pesos(62_000) }));
    const dollars = await due("2027-01-28");
    expect(dollars).toMatchObject({ currency: "USD", cents: 4_000, estimatedCents: pesos(60_000), pesosCents: pesos(62_000) });
    expect(dollars.lines.map(({ pesosCents }: { pesosCents: number }) => pesosCents)).toEqual([pesos(15_500), pesos(46_500)]);
    expect((await due("2027-02-05")).paidOn).toBeNull();
  });

  it("CRED-17 the amount he corrects is only of that month", async () => {
    const { id } = await addRent();
    await ok(pay({ recurringId: id, paidOn: "2027-01-10", pesosCents: pesos(310_000) }));
    expect([(await due("2027-01-10")).pesosCents, (await due("2027-02-10")).pesosCents]).toEqual([pesos(310_000), pesos(300_000)]);
  });

  it("CRED-04 what repeats in dollars uses the last rate the app knows", async () => {
    await env.DB.prepare("INSERT OR REPLACE INTO dollar_rates VALUES ('ciudad', 160000, '2099-01-01', '2027-01-12T00:00:00Z')").run();
    await ok(me.call("POST", "/api/recurring", { detail: "Música", categoryId: home, payment: { method: "card", cardId: card }, currency: "USD", fromMonth: "2027-01", cents: 1_000 }));
    expect(await due("2027-01-28")).toMatchObject({ cents: 1_000, pesosCents: pesos(16_000) });
  });

  it("CRED-06 he copies the taxes and charges of a statement, changes them and takes them out", async () => {
    await buy("Campera", "2027-01-10", 60_000);
    const put = (cents: unknown, who = me) => who.call("PUT", `/api/cards/${card}/charges/2027-01`, { cents });
    expect(await ok(put(pesos(1_000)))).toEqual({ cardId: card, month: "2027-01", cents: pesos(1_000) });
    await ok(put(pesos(1_200)));
    expect(await due("2027-02-05")).toMatchObject({ pesosCents: pesos(61_200), lines: [{ kind: "purchase" }, { kind: "charges", pesosCents: pesos(1_200) }] });
    await ok(put(0));
    expect((await due("2027-02-05")).lines).toHaveLength(1);
    // And the changes are recorded; a wrong amount or somebody else's card is refused
    const { results } = await env.DB.prepare("SELECT operation FROM audit_log WHERE entity = 'statement_charges' AND entity_id = ? ORDER BY id").bind(`${card}/2027-01`).all<{ operation: string }>();
    expect(results.map(({ operation }) => operation)).toEqual(["create", "update", "update"]);
    expect((await put(-1)).status).toBe(400);
    expect((await put(5, await newPerson())).status).toBe(404);
  });

  it("ADR-0007 sending a mark again does not repeat it, and marking it twice says it already is", async () => {
    await buy("Campera", "2027-01-10", 60_000);
    const body = { id: crypto.randomUUID(), cardId: card };
    expect([(await pay(body)).status, (await pay(body)).status]).toEqual([201, 200]);
    expect(await pay({ cardId: card })).toMatchObject({ status: 409, body: { current: { id: body.id } } });
  });

  it.each([
    ["nothing to pay in that month", () => ({ cardId: card, month: "2026-01" })],
    ["no dollars in that statement", () => ({ cardId: card, currency: "USD" })],
    ["neither a card nor a recurring expense", () => ({})],
    ["a day that does not exist", () => ({ cardId: card, paidOn: "2027-02-30" })],
    ["a cost of 0", () => ({ cardId: card, pesosCents: 0 })],
  ])("CRED-08 refuses a mark with %s", async (_, wrong) => {
    await buy("Campera", "2027-01-10", 60_000);
    expect((await pay(wrong())).status).toBe(400);
  });

  it("ADR-0019 nobody sees, marks or undoes the payments of somebody else", async () => {
    await buy("Campera", "2027-01-10", 60_000);
    const mark = await ok(pay({ cardId: card }));
    const other = await newPerson();
    expect(await ok(other.call("GET", "/api/payments"))).toEqual([]);
    expect((await other.call("POST", "/api/payments", { cardId: card, month: "2027-01", currency: "ARS", paidOn: "2027-02-05" })).status).toBe(400);
    expect((await other.call("PATCH", `/api/payments/${mark.id}`, { version: 1, discarded: true })).status).toBe(404);
  });
});

describe("His card rules", () => {
  const change = (data: object) => me.call("PATCH", "/api/card-rules", data);

  it("CRED-07, CRED-18 they start empty, and he sets, changes and empties them", async () => {
    expect(await ok(me.call("GET", "/api/card-rules"))).toEqual({ largeCents: null, limitCents: null, dollars: true, subscriptions: true, version: 0 });
    await ok(change({ version: 0, limitCents: pesos(70_000) }));
    const rules = await ok(change({ version: 1, largeCents: pesos(80_000), dollars: false }));
    expect(rules).toEqual({ largeCents: pesos(80_000), limitCents: pesos(70_000), dollars: false, subscriptions: true, version: 2 });
    expect(await ok(me.call("GET", "/api/card-rules"))).toEqual(rules);
    expect((await ok(change({ version: 2, limitCents: null }))).limitCents).toBeNull();
  });

  it("ADR-0005 an old version is refused, also the first time", async () => {
    await ok(change({ version: 0, largeCents: 5 }));
    for (const version of [0, 7]) expect(await change({ version, largeCents: 6 })).toMatchObject({ status: 409, body: { current: { largeCents: 5, version: 1 } } });
  });

  it.each([{ largeCents: 5 }, { version: 0 }, { version: 0, largeCents: 0 }, { version: 0, dollars: "sí" }])("CRED-18 refuses %j", async (wrong) => {
    expect((await change(wrong)).status).toBe(400);
  });
});

describe("The cards inside the budget", () => {
  const start = (startedOn: string, more: object = {}) => ok(me.call("POST", "/api/budgets", { startedOn, salaryCents: pesos(1_000_000), cardsInside: true, ...more }));
  const confirm = (one: { id: string; version: number }) => ok(me.call("PATCH", `/api/budgets/${one.id}`, { version: one.version, confirmed: true }));
  const read = ({ id }: { id: string }) => ok(me.call("GET", `/api/budgets/${id}`));
  const line = (one: { lines: { categoryId: string }[] }, id: string) => one.lines.find(({ categoryId }) => categoryId === id);

  it("BUD-20, BUD-21, BUD-22 February has the statement and the rent inside, and suggests at least that", async () => {
    // Given January, with headphones in 3 instalments and a rent he paid
    const january = await confirm(await start("2027-01-04"));
    await buy("Auriculares", "2027-01-10", 90_000, 3);
    const { id: rent } = await addRent();
    await ok(pay({ recurringId: rent, paidOn: "2027-01-10" }));
    expect(line(await read(january), home)).toMatchObject({ spent: pesos(300_000), committed: 0 });
    expect(line(await read(january), clothes)).toMatchObject({ spent: 0, committed: 0 });
    // When he is paid on February 4
    at("2027-02-04");
    const february = await start("2027-02-04");
    // Then it suggests what is committed, and what is left to share out subtracts it only once
    expect(line(february, clothes)).toMatchObject({ original: pesos(30_000), committed: pesos(30_000), available: 0 });
    expect(line(february, home)).toMatchObject({ original: pesos(300_000), committed: pesos(300_000) });
    expect(february).toMatchObject({ cardsInside: true, cardsCents: 0, cardsDueCents: pesos(30_000), leftToShareCents: pesos(670_000) });
    // And paying the statement moves it to what was spent
    await confirm(february);
    await ok(pay({ cardId: card }));
    expect(line(await read(february), clothes)).toMatchObject({ spent: pesos(30_000), fixed: pesos(30_000), committed: 0, available: 0 });
  });

  it("CRED-19 what he did not pay in January goes to February, and leaves January", async () => {
    // Given a rent due on January 10 that he did not mark
    const january = await confirm(await start("2027-01-04"));
    await addRent();
    expect(line(await read(january), home)).toMatchObject({ committed: pesos(300_000) });
    // When February starts. Then it has two
    at("2027-02-04");
    const february = await confirm(await start("2027-02-04"));
    expect(line(await read(february), home)).toMatchObject({ committed: pesos(600_000) });
    expect(line(await read(january), home)).toMatchObject({ committed: 0, spent: 0 });
  });

  it("BUD-24 what he says he had paid stays in the month that ends", async () => {
    const january = await confirm(await start("2027-01-04"));
    const { id: rent } = await addRent();
    at("2027-02-04");
    await ok(pay({ recurringId: rent, paidOn: "2027-02-03" }));
    const february = await confirm(await start("2027-02-04"));
    expect(line(await read(january), home)).toMatchObject({ spent: pesos(300_000) });
    expect(line(await read(february), home)).toMatchObject({ spent: 0, committed: pesos(300_000) });
    // And it is what was left of January
    expect((await read(february)).previousLeftOverCents).toBe(pesos(700_000));
  });

  it("BUD-23 a month with the cards by hand stays as it is: only what is not on a card counts, once he pays it", async () => {
    // Given a month like the ones before delivery 3, with a statement and a rent
    const january = await confirm(await start("2027-01-04", { cardsInside: undefined, cardsCents: pesos(150_000) }));
    await buy("Campera", "2026-12-20", 60_000);
    const { id: rent } = await addRent();
    // When he looks at it. Then the statement of January 5 is not counted twice, and the rent is not there yet
    expect(await read(january)).toMatchObject({ cardsInside: false, cardsDueCents: 0, leftToShareCents: pesos(850_000) });
    expect(line(await read(january), clothes)).toMatchObject({ spent: 0, committed: 0 });
    expect(line(await read(january), home)).toMatchObject({ spent: 0, committed: 0 });
    await ok(pay({ recurringId: rent, paidOn: "2027-01-10" }));
    expect(line(await read(january), home)).toMatchObject({ spent: pesos(300_000) });
  });

  it("CRED-06 the taxes and charges go to Cargos de tarjeta", async () => {
    await confirm(await start("2027-01-04"));
    await buy("Campera", "2026-12-20", 60_000);
    await ok(me.call("PUT", `/api/cards/${card}/charges/2026-12`, { cents: pesos(1_200) }));
    const charges = (await ok(me.call("GET", "/api/categories"))).find(({ role }: { role: string }) => role === "card_charges").id;
    const [january] = await ok(me.call("GET", "/api/budgets"));
    expect(line(await read(january), charges)).toMatchObject({ committed: pesos(1_200) });
  });

  it("BUD-13, BUD-20 with the cards inside there is no amount by hand, and that does not change later", async () => {
    expect((await me.call("POST", "/api/budgets", { startedOn: "2027-01-04", salaryCents: 5, cardsInside: true, cardsCents: 5 })).status).toBe(400);
    const january = await start("2027-01-04");
    expect((await me.call("PATCH", `/api/budgets/${january.id}`, { version: 1, cardsCents: 5 })).status).toBe(400);
    expect((await me.call("PATCH", `/api/budgets/${january.id}`, { version: 1, cardsInside: false })).status).toBe(400);
  });
});
