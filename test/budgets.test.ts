// His months through the API (docs/specs/budget.md, ADR-0023). Given-When-Then. Names and amounts are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

interface Line {
  categoryId: string | null;
  undetailed: boolean;
  original: number | null;
  adjusted: number | null;
  spent: number;
  available: number | null;
  reason: string | null;
}
interface Budget {
  id: string;
  startedOn: string;
  endsOn: string | null;
  confirmedAt: string | null;
  discardedAt: string | null;
  version: number;
  leftToShareCents: number;
  lines: (Line & { inside: Line[] })[];
  previousLines: (Line & { inside: Line[] })[] | null;
}

const pesos = (amount: number) => amount * 100;
let me: Person;
let outings: string;
let dates: string;
let market: string;

beforeEach(async () => {
  me = await newPerson();
  outings = await category("Salidas");
  dates = await category("Citas", outings);
  market = await category("Súper");
});

async function category(name: string, parentId: string | null = null): Promise<string> {
  const res = await me.call("POST", "/api/categories", { name, parentId, color: "#2f6fde" });
  expect(res.status, res.text).toBe(201);
  return res.body.id;
}
async function spend(categoryId: string, amount: number, date: string, payment: object = { method: "account" }) {
  const data = { phrase: "", detail: "Algo", categoryId, date, payment, amount: { cents: pesos(amount), currency: "ARS" }, loadedAt: `${date}T12:00:00.000Z` };
  const res = await me.call("POST", "/api/expenses", data);
  expect(res.status, res.text).toBe(201);
  return res.body as { id: string; version: number };
}
const paid = (startedOn: string, more: object = {}) => me.call("POST", "/api/budgets", { startedOn, salaryCents: pesos(1_000_000), ...more });
const change = (one: Budget, changes: object) => me.call("PATCH", `/api/budgets/${one.id}`, { version: one.version, ...changes });
const put = (one: Budget, categoryId: string, amount: number, more: object = {}) =>
  me.call("POST", `/api/budgets/${one.id}/estimates`, { categoryId, cents: pesos(amount), ...more });
const now = async ({ id }: Budget) => (await me.call("GET", `/api/budgets/${id}`)).body as Budget;
const list = async () => (await me.call("GET", "/api/budgets")).body as Budget[];
async function ok(answer: ReturnType<typeof paid>): Promise<Budget> {
  const res = await answer;
  expect([200, 201], res.text).toContain(res.status);
  return res.body;
}
/** A month already started, with what he estimated in each category. */
async function started(startedOn: string, estimates: [string, number][] = []): Promise<Budget> {
  let one = await ok(paid(startedOn));
  for (const [id, amount] of estimates) one = await ok(put(one, id, amount));
  return ok(change(one, { confirmed: true }));
}
const line = (lines: Budget["lines"] | null, id: string, undetailed = false) =>
  lines!.flatMap((group) => [group, ...group.inside]).find((one) => one.categoryId === id && one.undetailed === undetailed)!;

describe("Building a month", () => {
  it("BUD-01, BUD-03 it is a draft until he starts it, and the previous one stays open", async () => {
    // Given a month already started
    const january = await started("2027-01-04");
    // When he is paid again and starts building the next one
    const february = await ok(paid("2027-02-05"));
    // Then January is still open; and when February starts, it ends the day before
    expect((await list()).map(({ id, endsOn, confirmedAt }) => [id, endsOn, !!confirmedAt])).toEqual([[february.id, null, false], [january.id, null, true]]);
    await ok(change(february, { confirmed: true }));
    expect((await list()).map(({ id, endsOn }) => [id, endsOn])).toEqual([[february.id, null], [january.id, "2027-02-04"]]);
  });

  it("BUD-02, BUD-10 the draft comes with what he spent in the previous month, or what he had estimated", async () => {
    // Given January, where he spent in Citas and not in Súper, also straight in Salidas
    await started("2027-01-04", [[dates, 50_000], [market, 200_000]]);
    await spend(dates, 64_000, "2027-01-20");
    await spend(outings, 3_000, "2027-01-21");
    // When February is built, with an expense that is already of February
    await spend(dates, 9_000, "2027-02-06");
    const february = await ok(paid("2027-02-05"));
    // Then each one has its suggestion, and January's numbers are next to it, up to the day before
    expect(line(february.lines, dates)).toMatchObject({ original: pesos(64_000), spent: pesos(9_000) });
    expect(line(february.lines, market).original).toBe(pesos(200_000));
    expect(line(february.lines, outings, true).original).toBe(pesos(3_000));
    expect(line(february.lines, outings).adjusted).toBe(pesos(67_000));
    expect(line(february.previousLines, dates)).toMatchObject({ adjusted: pesos(50_000), spent: pesos(64_000) });
  });

  it("BUD-02 the first month starts empty, and an archived category is not suggested", async () => {
    // Given an expense before the first month
    await spend(dates, 5_000, "2027-01-02");
    const january = await ok(paid("2027-01-04"));
    expect(january.previousLines).toBeNull();
    expect(line(january.lines, dates).original).toBeNull();
    // When Súper has an estimate and is archived before February
    await ok(put(january, market, 200_000));
    await ok(change(january, { confirmed: true }));
    const [{ version }] = (await me.call("GET", "/api/categories")).body.filter(({ id }: { id: string }) => id === market);
    await me.call("PATCH", `/api/categories/${market}`, { version, archived: true });
    // Then February does not have it
    expect(line((await ok(paid("2027-02-05"))).lines, market)).toBeUndefined();
  });

  it("BUD-02 changing an estimate of the draft replaces it", async () => {
    // Given an estimate
    const january = await ok(paid("2027-01-04"));
    expect((await put(january, dates, 60_000)).status).toBe(201);
    // When he changes it
    const again = await put(january, dates, 70_000);
    // Then it is the original plan, there is only one, and the change is recorded
    expect(again.status).toBe(200);
    expect(line(again.body.lines, dates)).toMatchObject({ original: pesos(70_000), adjusted: pesos(70_000) });
    const rows = await env.DB.prepare("SELECT id FROM estimates WHERE budget_id = ?").bind(january.id).all<{ id: string }>();
    expect(rows.results).toHaveLength(1);
    const log = await env.DB.prepare("SELECT operation FROM audit_log WHERE entity_id = ? ORDER BY id").bind(rows.results[0]!.id).all<{ operation: string }>();
    expect(log.results.map(({ operation }) => operation)).toEqual(["create", "update"]);
  });

  it("BUD-03, BUD-13, BUD-14 the example of the spec leaves $310.000, and below zero it does not start", async () => {
    // Given the cards, the savings and the estimates of the example
    let january = await ok(paid("2027-01-04", { cardsCents: pesos(150_000), savingsCents: pesos(200_000) }));
    await ok(put(january, dates, 100_000));
    january = await ok(put(january, market, 240_000));
    expect(january.leftToShareCents).toBe(pesos(310_000));
    // When he plans one peso more than what he has
    january = await ok(put(january, market, 550_001));
    // Then it does not start and nothing is lost; with zero it does
    expect((await change(january, { confirmed: true })).status).toBe(400);
    expect(await now(january)).toMatchObject({ confirmedAt: null, leftToShareCents: pesos(-1) });
    january = await ok(put(january, market, 550_000));
    expect(await ok(change(january, { confirmed: true }))).toMatchObject({ leftToShareCents: 0, confirmedAt: expect.any(String) });
  });

  it("BUD-03 the same change that starts it can leave it below zero, and then it does not start either", async () => {
    const january = await ok(paid("2027-01-04"));
    expect((await change(january, { confirmed: true, cardsCents: pesos(1_000_001) })).status).toBe(400);
    expect((await now(january)).confirmedAt).toBeNull();
  });

  it("BUD-01 there is one draft at a time, and sending it again does not repeat it", async () => {
    // Given a draft
    const id = crypto.randomUUID();
    const first = await paid("2027-01-04", { id });
    expect(first.status).toBe(201);
    // When it is sent again, and another one is created
    // Then the first is the same, and the second is told which one there is
    expect(await paid("2027-01-04", { id })).toMatchObject({ status: 200, body: { id, version: 1 } });
    expect(await paid("2027-02-04")).toMatchObject({ status: 409, body: { current: { id } } });
    expect(await list()).toHaveLength(1);
  });

  it.each([
    ["without a salary", { salaryCents: undefined }],
    ["with a salary below zero", { salaryCents: -1 }],
    ["with half a cent", { cardsCents: 0.5 }],
    ["with a day that does not exist", { startedOn: "2027-02-30" }],
    ["with an id that is not one", { id: "enero" }],
  ])("BUD-01 a month %s is refused", async (_, wrong) => {
    expect((await paid("2027-01-04", wrong)).status).toBe(400);
    expect(await list()).toEqual([]);
  });
});

describe("The days of a month", () => {
  it("BUD-07 an expense is in the month of its date, and correcting the start moves it", async () => {
    // Given he marked "Cobré" on the 6th, with an expense of the 5th
    await started("2026-12-04");
    let january = await started("2027-01-06");
    await spend(dates, 10_000, "2027-01-05");
    await spend(dates, 1_000, "2027-01-06");
    expect(line((await now(january)).lines, dates).spent).toBe(pesos(1_000));
    // When he corrects it to the 4th
    january = await ok(change(january, { startedOn: "2027-01-04" }));
    // Then both are of January
    expect(line(january.lines, dates).spent).toBe(pesos(11_000));
    expect((await list()).at(-1)!.endsOn).toBe("2027-01-03");
  });

  it("BUD-07 a month cannot start before the previous one nor after the next one", async () => {
    // Given three months
    await started("2026-12-04");
    const january = await started("2027-01-04");
    await started("2027-02-04");
    // When the one in the middle is moved, or another one is created in the past
    // Then only a day between the other two is accepted
    for (const wrong of ["2026-12-04", "2026-11-30", "2027-02-04", "2027-02-20"]) expect((await change(january, { startedOn: wrong })).status, wrong).toBe(400);
    expect((await paid("2027-01-20")).status).toBe(400);
    expect((await change(january, { startedOn: "2027-01-05" })).status).toBe(200);
  });

  it("BUD-08 undoing Cobré gives its expenses back to the previous month, and it can be brought back", async () => {
    // Given February started by mistake, with an expense
    const january = await started("2027-01-04");
    const february = await started("2027-02-04", [[dates, 60_000]]);
    await spend(dates, 7_000, "2027-02-10");
    // When he undoes it
    const undone = await ok(change(february, { discarded: true }));
    // Then January is open again, with the expense
    expect((await list()).map(({ id, endsOn }) => [id, endsOn])).toEqual([[january.id, null]]);
    expect(line((await now(january)).lines, dates).spent).toBe(pesos(7_000));
    // And brought back, it has everything it had
    expect(line((await ok(change(undone, { discarded: false }))).lines, dates)).toMatchObject({ original: pesos(60_000), spent: pesos(7_000) });
  });

  it("BUD-08 only the last month can be undone, and it does not come back over another one", async () => {
    const january = await started("2027-01-04");
    const february = await started("2027-02-04");
    expect((await change(january, { discarded: true })).status).toBe(400);
    const undone = await ok(change(february, { discarded: true }));
    await ok(paid("2027-02-06"));
    expect((await change(undone, { discarded: false })).status).toBe(400);
  });
});

describe("During the month", () => {
  it("BUD-04, BUD-05 an adjustment is another row: the original plan stays and it says why", async () => {
    // Given Citas with $60.000 in a month already started
    const january = await started("2027-01-04", [[dates, 60_000]]);
    // When he raises it twice, and adds Súper
    await ok(put(january, dates, 90_000));
    await ok(put(january, dates, 80_000, { reason: "  cumpleaños " }));
    const after = await ok(put(january, market, 20_000));
    // Then the last one counts
    expect(line(after.lines, dates)).toMatchObject({ original: pesos(60_000), adjusted: pesos(80_000), reason: "cumpleaños", available: pesos(80_000) });
    expect(line(after.lines, market)).toMatchObject({ original: null, adjusted: pesos(20_000) });
  });

  it("BUD-04 from now on, the next month suggests it instead of what he spent", async () => {
    const january = await started("2027-01-04", [[market, 240_000], [dates, 60_000]]);
    await ok(put(january, market, 300_000, { ongoing: true }));
    await ok(put(january, dates, 80_000));
    await spend(market, 250_000, "2027-01-15");
    await spend(dates, 75_000, "2027-01-15");
    const february = await ok(paid("2027-02-04"));
    expect(line(february.lines, market).original).toBe(pesos(300_000));
    expect(line(february.lines, dates).original).toBe(pesos(75_000));
  });

  it("BUD-03 an adjustment can leave it below zero, and the amounts of the month can be corrected", async () => {
    // Given a month already started
    const january = await started("2027-01-04", [[market, 900_000]]);
    // When he adjusts over what he has, and corrects the cards (BUD-13)
    expect((await ok(put(january, market, 1_100_000))).leftToShareCents).toBe(pesos(-100_000));
    expect((await ok(change(january, { cardsCents: pesos(50_000) }))).leftToShareCents).toBe(pesos(-150_000));
  });

  it("BUD-04 sending an adjustment again does not repeat it", async () => {
    const january = await started("2027-01-04", [[dates, 60_000]]);
    const id = crypto.randomUUID();
    expect((await put(january, dates, 80_000, { id })).status).toBe(201);
    await ok(put(january, dates, 90_000));
    // Then the one that arrived later is still the last
    const again = await put(january, dates, 80_000, { id });
    expect([again.status, line(again.body.lines, dates).adjusted]).toEqual([200, pesos(90_000)]);
    // And that id is not for another one
    expect((await put(january, market, 1, { id })).status).toBe(400);
  });

  it("BUD-17 a purchase with a card and a discarded one do not count", async () => {
    const january = await started("2027-01-04", [[market, 100_000]]);
    await spend(market, 30_000, "2027-01-10", { method: "card" });
    const wrong = await spend(market, 9_000, "2027-01-10");
    await me.call("PATCH", `/api/expenses/${wrong.id}`, { version: wrong.version, discarded: true });
    await spend(market, 1_000, "2027-01-10");
    expect(line((await now(january)).lines, market)).toMatchObject({ spent: pesos(1_000), available: pesos(99_000) });
  });

  it("BUD-13, VIEW-07 a month that ended keeps its plan, and its expenses can still be corrected", async () => {
    // Given January ended
    const january = await started("2027-01-04", [[market, 100_000]]);
    const expense = await spend(market, 30_000, "2027-01-10");
    await started("2027-02-04");
    // When he adjusts its plan, and then corrects its expense
    expect((await put(january, market, 200_000)).status).toBe(400);
    await me.call("PATCH", `/api/expenses/${expense.id}`, { version: expense.version, amount: { cents: pesos(35_000), currency: "ARS" } });
    // Then only the expense changes
    expect(line((await now(january)).lines, market)).toMatchObject({ adjusted: pesos(100_000), spent: pesos(35_000) });
  });

  it.each([
    ["below zero", { cents: -1 }],
    ["without a category", { categoryId: null }],
    ["in a category that does not exist", { categoryId: crypto.randomUUID() }],
    ["with a reason that is not a text", { reason: 5 }],
    ["from now on, with something else", { ongoing: "sí" }],
  ])("BUD-04 an estimate %s is refused", async (_, wrong) => {
    const january = await started("2027-01-04");
    expect((await put(january, dates, 1, wrong)).status).toBe(400);
  });

  it("BUD-02 in a draft an estimate has no reason nor is from now on", async () => {
    const january = await ok(paid("2027-01-04"));
    expect((await put(january, dates, 1, { ongoing: true })).status).toBe(400);
    expect((await put(january, dates, 1, { reason: "algo" })).status).toBe(400);
  });
});

describe("Safety", () => {
  it("ADR-0005 a change based on an old version is refused, with the one there is now", async () => {
    const january = await ok(paid("2027-01-04"));
    await ok(change(january, { salaryCents: pesos(1_200_000) }));
    expect(await change(january, { salaryCents: 1 })).toMatchObject({ status: 409, body: { current: { version: 2, salaryCents: pesos(1_200_000) } } });
  });

  it("ADR-0006 every change is recorded, and undoing is a delete that keeps the row", async () => {
    const january = await ok(paid("2027-01-04"));
    await ok(change(await ok(change(january, { cardsCents: 5 })), { discarded: true }));
    const { results } = await env.DB.prepare("SELECT operation FROM audit_log WHERE entity_id = ? ORDER BY id").bind(january.id).all<{ operation: string }>();
    expect(results.map(({ operation }) => operation)).toEqual(["create", "update", "delete"]);
    // And an undone month takes no estimates
    expect((await put(january, dates, 1)).status).toBe(404);
  });

  it("ADR-0019 somebody else's month and categories do not exist", async () => {
    const january = await ok(paid("2027-01-04"));
    const other = await newPerson();
    expect((await other.call("GET", `/api/budgets/${january.id}`)).status).toBe(404);
    expect((await other.call("PATCH", `/api/budgets/${january.id}`, { version: 1, cardsCents: 1 })).status).toBe(404);
    expect((await other.call("POST", `/api/budgets/${january.id}/estimates`, { categoryId: dates, cents: 1 })).status).toBe(404);
    expect((await other.call("GET", "/api/budgets")).body).toEqual([]);
    const his = (await other.call("POST", "/api/budgets", { startedOn: "2027-01-04", salaryCents: 1 })).body;
    expect((await other.call("POST", `/api/budgets/${his.id}/estimates`, { categoryId: dates, cents: 1 })).status).toBe(400);
  });

  it.each([{}, { confirmed: false }, { discarded: "sí" }, { startedOn: "mañana" }, { savingsCents: -5 }])("ADR-0005 the change %j is refused", async (wrong) => {
    expect((await change(await ok(paid("2027-01-04")), wrong)).status).toBe(400);
  });
});
