// Debts and split expenses inside the month and the payments, through the API (docs/specs/debts.md, docs/specs/split.md).
// What is calculated is tested in test/debts.test.ts. Given-When-Then. Names and amounts are invented.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newPerson, type Person } from "./helpers";

const pesos = (amount: number) => ({ cents: amount * 100, currency: "ARS" });
let me: Person;
let out: string;
let debtCategory: string;
let january: string;

beforeEach(async () => {
  vi.setSystemTime("2027-01-20T15:00:00Z");
  me = await newPerson();
  out = (await me.call("POST", "/api/categories", { name: "Salidas", color: "#2f6fde" })).body.id;
  debtCategory = (await me.call("GET", "/api/categories")).body.find(({ role }: { role: string }) => role === "debt").id;
  january = await startMonth("2027-01-04");
});
afterEach(() => void vi.useRealTimers());

async function startMonth(startedOn: string): Promise<string> {
  const { id, version } = (await me.call("POST", "/api/budgets", { startedOn, salaryCents: 100_000_000 })).body;
  await me.call("PATCH", `/api/budgets/${id}`, { version, confirmed: true });
  return id;
}
const spend = (amount: number, date: string, shares: object[], more: object = {}) =>
  me.call("POST", "/api/expenses", { phrase: "x", detail: "Algo", categoryId: out, amount: pesos(amount), date, loadedAt: `${date}T12:00:00.000Z`, shares, ...more });
const owe = (more: object = {}) => me.call("POST", "/api/debts", { person: "Pablo", side: "his", detail: "Entrada", amount: pesos(50_000), categoryId: out, date: "2027-01-15", ...more });
/** Spent and committed in each category that has something. */
const month = async (id: string) =>
  Object.fromEntries(
    (await me.call("GET", `/api/budgets/${id}`)).body.lines
      .filter(({ spent, committed }: { spent: number; committed: number }) => spent || committed)
      .map(({ categoryId, spent, committed }: { categoryId: string; spent: number; committed: number }) => [categoryId === out ? "Salidas" : categoryId === debtCategory ? "Deuda" : categoryId, [spent / 100, committed / 100]]),
  );
const payments = async () => (await me.call("GET", "/api/payments")).body;

describe("Debts inside the month", () => {
  it("EXP-05 a split dinner counts his part in its category and the others in Deuda", async () => {
    // Given a dinner of $60.000 in which Juan and Caro owe $20.000 each
    await spend(60_000, "2027-01-10", [{ person: "Juan", cents: 2_000_000 }, { person: "Caro", cents: 2_000_000 }]);
    expect(await month(january)).toEqual({ Salidas: [20_000, 0], Deuda: [40_000, 0] });
    // When Juan gives it back, then Deuda goes down
    await spend(-20_000, "2027-01-18", [{ person: "Juan", cents: -2_000_000, settles: true }], { categoryId: debtCategory });
    expect(await month(january)).toEqual({ Salidas: [20_000, 0], Deuda: [20_000, 0] });
  });

  it("DEBT-04, DEBT-05 what he owes with a date is committed in its month and counts when he pays it", async () => {
    // Given $50.000 that he owes Pablo until January 30
    const { id, personId } = (await owe({ dueOn: "2027-01-30" })).body;
    // Then it is to be paid, and committed in Salidas
    expect(await payments()).toMatchObject([
      { debtId: id, cardId: null, recurringId: null, month: "2027-01", dueOn: "2027-01-30", paidOn: null, cents: 5_000_000, pesosCents: 5_000_000, lines: [{ kind: "debt", id, detail: "Entrada", categoryId: out }] },
    ]);
    expect(await month(january)).toEqual({ Salidas: [0, 50_000] });
    // When he pays a part, then the rest is left to pay
    await spend(20_000, "2027-01-20", [{ personId, cents: 2_000_000, settles: true, debtId: id }]);
    expect(await month(january)).toEqual({ Salidas: [20_000, 30_000] });
    // And when he pays everything there is nothing to pay
    await spend(30_000, "2027-01-20", [{ personId, cents: 3_000_000, settles: true, debtId: id }]);
    expect(await month(january)).toEqual({ Salidas: [50_000, 0] });
    expect(await payments()).toEqual([]);
  });

  it("DEBT-05 without a date, or if it is owed to him, it is not a payment and does not count", async () => {
    await owe();
    await owe({ person: "Juan", side: "theirs", categoryId: null, dueOn: "2027-01-30" });
    expect(await payments()).toEqual([]);
    expect(await month(january)).toEqual({});
  });

  it("DEBT-05, CRED-19 without a category it is committed in Deuda, and if it is late it goes to the new month", async () => {
    // Given something due on January 30, not paid, and a new month
    await owe({ categoryId: null, dueOn: "2027-01-30" });
    expect(await month(january)).toEqual({ Deuda: [0, 50_000] });
    vi.setSystemTime("2027-02-06T15:00:00Z");
    const february = await startMonth("2027-02-04");
    // Then it is in February
    expect([await month(january), await month(february)]).toEqual([{}, { Deuda: [0, 50_000] }]);
  });

  it("EXP-07 a split dinner with a card counts when he pays the statement, and it is still one purchase", async () => {
    // Given the dinner on a card that closes on the 25th and is due on the 2nd
    const dates = { from: "2027-01", closingDay: 25, dueDay: 2, dollarsDay: null };
    const cardId = (await me.call("POST", "/api/cards", { name: "Azul", dates })).body.id;
    await spend(60_000, "2027-01-10", [{ person: "Juan", cents: 2_000_000 }], { payment: { method: "card", cardId } });
    // Then it is committed in January in two categories
    expect(await month(january)).toEqual({ Salidas: [0, 40_000], Deuda: [0, 20_000] });
    const [statement] = await payments();
    expect(statement.lines).toMatchObject([{ kind: "purchase", cents: 6_000_000, parts: [{ categoryId: out, cents: 4_000_000 }, { categoryId: debtCategory, cents: 2_000_000 }] }]);
    // And Juan owes it since that day
    expect((await me.call("GET", "/api/debts")).body.items).toMatchObject([{ side: "theirs", date: "2027-01-10", leftCents: 2_000_000 }]);
  });

  it("DEBT-04 a payment of this month reaches what he owes from a previous one", async () => {
    // Given a debt of December and its payment in January, with nothing else
    await owe({ date: "2026-12-10", dueOn: null });
    await spend(50_000, "2027-01-10", [{ person: "Pablo", cents: 5_000_000, settles: true }], { categoryId: debtCategory });
    // Then it counts in the category of the debt
    expect(await month(january)).toEqual({ Salidas: [50_000, 0] });
  });
});
