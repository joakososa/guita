// "¿Lo compro?": the answer and its reasons (docs/specs/buy.md, ADR-0016). Given-When-Then. Every purchase, card and amount is
// invented.

import { describe, expect, it } from "vitest";
import { answerTo, type Asked, type Situation } from "../web/rules/buy.js";
import { paymentsOf } from "../web/rules/credit.js";
import { linesOf } from "../web/rules/month.js";

const pesos = (amount: number) => amount * 100;
const today = "2027-01-03";
const categories = [
  { id: "out", name: "Salidas", paced: true },
  { id: "dates", name: "Citas", parentId: "out", paced: true },
  { id: "clothes", name: "Ropa", paced: true },
];
const card = { id: "azul", name: "Azul", dates: [{ from: "2026-12", closingDay: 25, dueDay: 5, dollarsDay: null }] };
const purchase = (amount: number, changes: object = {}) => ({
  ...{ id: crypto.randomUUID(), detail: null, categoryId: "out", date: "2027-01-02", amount: { cents: pesos(amount), currency: "ARS" as const }, pesosCents: pesos(amount) },
  ...{ payment: { method: "card" as const, cardId: "azul" }, installments: 1, ...changes },
});
const paid = (amount: number, categoryId = "out") => purchase(amount, { categoryId, payment: { method: "account" } });
const noRules = { largeCents: null, limitCents: null, dollars: false, subscriptions: false };

/** January, paid on the 1st, with $100.000 for Salidas and $50.000 for Ropa; the rest is free or saved. */
function situation({ expenses = [], salary = 400_000, savings = 100_000, rules = {}, estimates = { out: 100_000, clothes: 50_000 } }: { expenses?: ReturnType<typeof purchase>[]; salary?: number; savings?: number; rules?: object; estimates?: Record<string, number> } = {}): Situation {
  const payments = paymentsOf({ cards: [card], expenses, recurring: [], charges: [], marks: [], until: "2027-12", rate: null });
  const lines = linesOf({ categories, estimates: Object.entries(estimates).map(([categoryId, amount]) => ({ categoryId, cents: pesos(amount), planned: true, ongoing: false, reason: null })), expenses });
  return {
    ...{ today, cards: [card], categories, payments, rules: { ...noRules, ...rules }, months: [{ startedOn: "2027-01-01" }], to: "2027-01-31" },
    budget: { startedOn: "2027-01-01", salaryCents: pesos(salary), incomes: [], savingsCents: pesos(savings), lines },
  };
}
const ask = (amount: number, changes: object = {}): Asked => purchase(amount, { date: today, ...changes });
const account = { payment: { method: "account" } };

describe("BUY-02 every month in which he would pay", () => {
  // $80.000 of Salidas are already taken in February, and $40.000 in March
  const expenses = [purchase(80_000, { installments: 2 }), purchase(40_000)];

  it("BUY-02 the example of the spec: it does not fit in February, with the budget of January", () => {
    // Given headphones for $90.000 in 3 instalments
    // When he asks
    const { answer, reasons, months } = answerTo(ask(90_000, { installments: 3 }), situation({ expenses }));
    // Then February is $10.000 short, and it is the reason
    expect(months.map(({ name, budgetCents, takenCents, freeCents, cents }) => [name, budgetCents, takenCents, freeCents, cents].map((one) => (typeof one === "number" ? one / 100 : one)))).toEqual([
      ["2027-02", 100_000, 80_000, 20_000, 30_000],
      ["2027-03", 100_000, 40_000, 60_000, 30_000],
      ["2027-04", 100_000, 0, 100_000, 30_000],
    ]);
    expect(answer).toBe("no");
    expect(reasons).toMatchObject([{ why: "short", categoryId: "out", months: [{ name: "2027-02", isSupposed: true, freeCents: pesos(20_000), cents: pesos(30_000) }] }]);
  });

  it("BUY-02 from the account it is this month, with what he already spent", () => {
    // Given $30.000 spent in Salidas
    const now = situation({ expenses: [paid(30_000)] });
    // When he asks for something of $80.000 and of $70.000
    // Then only the second one is enough
    expect(answerTo(ask(80_000, account), now)).toMatchObject({ answer: "no", months: [{ name: "2027-01", isSupposed: false, freeCents: pesos(70_000) }] });
    expect(answerTo(ask(70_000, account), now).answer).not.toBe("no");
  });

  it("BUY-02 a sub-category with its own estimate is the one that counts; without it, its category", () => {
    // Given Salidas with $20.000 for Citas and $80.000 for the rest, and Ropa without sub-categories
    const detailed = situation({ estimates: { out: 80_000, dates: 20_000 } });
    // When he asks in Citas
    // Then it is compared with those $20.000
    expect(answerTo(ask(30_000, { ...account, categoryId: "dates" }), detailed)).toMatchObject({ answer: "no", reasons: [{ why: "short", categoryId: "dates" }] });
    // And if Citas has no estimate, with the $100.000 of Salidas
    expect(answerTo(ask(5_000, { ...account, categoryId: "dates" }), situation())).toMatchObject({ answer: "yes", months: [{ categoryId: "out", freeCents: pesos(100_000) }] });
  });

  it("BUY-01 in a category he did not estimate there is nothing left", () => {
    expect(answerTo(ask(5_000, { ...account, categoryId: "clothes" }), situation({ estimates: { out: 100_000 } }))).toMatchObject({ answer: "no", months: [{ budgetCents: null, freeCents: 0 }] });
  });
});

describe("BUY-01 the answer", () => {
  it("BUY-01 Dale: it fits and breaks no rule", () => {
    // Given a month that has just started
    // When he asks for something small
    // Then there is nothing to say against it
    expect(answerTo(ask(9_000, account), situation())).toMatchObject({ answer: "yes", reasons: [] });
  });

  it("BUY-01 No te conviene: it fits but breaks his card rules", () => {
    // Given that he only uses the card from $50.000 on, and a limit of $20.000 a month
    const rules = { largeCents: pesos(50_000), limitCents: pesos(20_000) };
    // When he asks for something small, and for something in instalments
    // Then each one says which rule
    expect(answerTo(ask(10_000), situation({ rules }))).toMatchObject({ answer: "no", reasons: [{ why: "large", pesosCents: pesos(50_000) }] });
    expect(answerTo(ask(75_000, { installments: 3 }), situation({ rules }))).toMatchObject({ answer: "no", reasons: [{ why: "limit", months: [{ pesosCents: pesos(25_000) }, {}, {}] }] });
  });

  it("BUY-01 Pensalo: it is enough, but he would be going faster than the month", () => {
    // Given the 3rd of the month
    // When he asks for half of what he has for Salidas
    // Then it fits, and it warns him
    expect(answerTo(ask(50_000, account), situation())).toMatchObject({ answer: "think", reasons: [{ why: "fast", categoryId: "out" }] });
    // And with the card it is not of this month, so there is nothing to warn about
    expect(answerTo(ask(50_000), situation())).toMatchObject({ answer: "yes" });
  });

  it("BUY-01 Pensalo: what he went over in other categories would come out of his savings", () => {
    // Given $250.000, all shared out, and that he went over by $30.000 in Ropa
    const now = situation({ salary: 250_000, expenses: [paid(80_000, "clothes")] });
    // When he asks for something that fits in Salidas
    // Then the $30.000 are missing from what he set aside
    expect(answerTo(ask(9_000, account), now)).toMatchObject({ answer: "think", reasons: [{ why: "savings", cents: pesos(30_000) }] });
  });

  it("BUY-05 without a month it only looks at his card rules", () => {
    // Given that he has not built any month
    const without = { ...situation({ rules: { largeCents: pesos(50_000) } }), budget: null, months: [] };
    // When he asks
    // Then the rules are still there
    expect(answerTo(ask(900_000, account), without)).toEqual({ answer: "yes", reasons: [], months: [] });
    expect(answerTo(ask(10_000), without)).toMatchObject({ answer: "no", reasons: [{ why: "large" }], months: [] });
  });
});
