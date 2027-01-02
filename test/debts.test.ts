// What each person owes, and where it counts (docs/specs/debts.md, docs/specs/split.md, ADR-0016). Given-When-Then. Every
// person and amount is invented.

import { describe, expect, it } from "vitest";
import { countedIn, paymentsOf } from "../web/rules/credit.js";
import { cardDebtsOf, debtFrom, debtsOf, totalsOf, withParts as partsWith, type Debt, type DebtExpense, type Share } from "../web/rules/debts.js";
import { linesOf } from "../web/rules/month.js";

const money = (pesos: number, currency: "ARS" | "USD" = "ARS") => ({ cents: pesos * 100, currency });
const expense = (id: string, date: string, pesos: number, shares: Share[], changes: Partial<DebtExpense> = {}): DebtExpense => ({
  ...{ id, date, detail: id, categoryId: "debt", amount: money(pesos), pesosCents: pesos * 100, shares, payment: { method: "account" }, installments: 1 },
  ...changes,
});
const share = (personId: string, pesos: number, settles = false, debtId: string | null = null): Share => ({ personId, cents: pesos * 100, settles, debtId });
const debt = (id: string, personId: string, pesos: number, changes: Partial<Debt> = {}): Debt => ({
  ...{ id, personId, side: "his", detail: id, categoryId: null, amount: money(pesos), date: "2027-01-10", dueOn: null },
  ...changes,
});
const left = (data: { expenses?: DebtExpense[]; debts?: Debt[] }) =>
  debtsOf({ expenses: data.expenses ?? [], debts: data.debts ?? [] })
    .items.filter((item) => item.leftCents)
    .map(({ personId, side, detail, leftCents }) => [personId, side, detail, leftCents / 100]);

const categories = [{ id: "out", name: "Salidas" }, { id: "debt", name: "Deuda", role: "debt" }];
const withParts = (expenses: DebtExpense[], debts: Debt[], debtCategoryId: string) => partsWith(expenses, debtsOf({ expenses, debts }).chunks, debtCategoryId);
/** What each category spent, through the budget of the month. */
const spent = (expenses: DebtExpense[], debts: Debt[] = []) =>
  Object.fromEntries(linesOf({ categories, estimates: [], expenses: withParts(expenses, debts, "debt") }).map(({ categoryId, spent }) => [categoryId, spent / 100]));

describe("DEBT-01 to DEBT-03 lending and getting it back", () => {
  const lent = expense("lent", "2027-01-10", 30_000, [share("caro", 30_000)]);
  const back = expense("back", "2027-01-25", -10_000, [share("caro", -10_000, true)]);

  it("DEBT-01, DEBT-02 what is left goes down with each partial payment", () => {
    // Given $30.000 lent to Caro
    expect(left({ expenses: [lent] })).toEqual([["caro", "theirs", "lent", 30_000]]);
    // When $10.000 come back
    // Then $20.000 are left, and with the rest nothing is
    expect(left({ expenses: [lent, back] })).toEqual([["caro", "theirs", "lent", 20_000]]);
    expect(left({ expenses: [lent, back, expense("rest", "2027-02-01", -20_000, [share("caro", -20_000, true)])] })).toEqual([]);
  });

  it("DEBT-03 lending adds to Deuda and getting it back subtracts", () => {
    expect(spent([lent, back])).toEqual({ out: 0, debt: 20_000 });
  });

  it("DEBT-01 what he borrows he owes, and paying it back leaves Deuda in zero", () => {
    // Given $50.000 that Ana lent him
    const borrowed = expense("borrowed", "2027-01-10", -50_000, [share("ana", -50_000)]);
    expect(left({ expenses: [borrowed] })).toEqual([["ana", "his", "borrowed", 50_000]]);
    // When he pays it
    const paid = expense("paid", "2027-01-20", 50_000, [share("ana", 50_000, true)]);
    // Then there is nothing left
    expect(left({ expenses: [borrowed, paid] })).toEqual([]);
    expect(spent([borrowed, paid])).toEqual({ out: 0, debt: 0 });
  });
});

describe("DEBT-04 what he owes counts when he pays it", () => {
  const ticket = debt("ticket", "pablo", 50_000, { categoryId: "out" });

  it("DEBT-04 in the category of what it was", () => {
    // Given a ticket of Salidas that Pablo paid
    expect(spent([], [ticket])).toEqual({ out: 0, debt: 0 });
    // When he pays Pablo
    const paid = expense("paid", "2027-02-20", 50_000, [share("pablo", 50_000, true)]);
    // Then it counts in Salidas, not in Deuda
    expect(spent([paid], [ticket])).toEqual({ out: 50_000, debt: 0 });
    expect(left({ expenses: [paid], debts: [ticket] })).toEqual([]);
  });

  it("DEBT-04 without a category, in Deuda; and one payment can cover both", () => {
    // Given the ticket and something else without a category
    const other = debt("other", "pablo", 20_000, { date: "2027-01-12" });
    // When he pays $60.000
    const paid = expense("paid", "2027-02-20", 60_000, [share("pablo", 60_000, true)]);
    // Then each part counts where it belongs
    expect(spent([paid], [ticket, other])).toEqual({ out: 50_000, debt: 10_000 });
    expect(left({ expenses: [paid], debts: [ticket, other] })).toEqual([["pablo", "his", "other", 10_000]]);
  });
});

describe("DEBT-06 which debt a payment goes to", () => {
  const dinner = expense("dinner", "2027-01-05", 20_000, [share("juan", 20_000)]);
  const taxi = expense("taxi", "2027-01-08", 15_000, [share("juan", 15_000)]);

  it("DEBT-06 first to the oldest one", () => {
    // Given a dinner and a taxi, loaded in any order
    const back = expense("back", "2027-01-20", -25_000, [share("juan", -25_000, true)]);
    // Then the dinner is settled and $10.000 of the taxi are left
    expect(left({ expenses: [back, taxi, dinner] })).toEqual([["juan", "theirs", "taxi", 10_000]]);
  });

  it("DEBT-06, DEBT-05 unless he marks one of them", () => {
    // Given two debts with Pablo, and the newest one marked as paid in Vence
    const debts = [debt("old", "pablo", 30_000), debt("new", "pablo", 50_000, { date: "2027-01-12", dueOn: "2027-02-20" })];
    const paid = expense("paid", "2027-02-20", 50_000, [share("pablo", 50_000, true, "new")]);
    // Then the old one is still there
    expect(left({ expenses: [paid], debts })).toEqual([["pablo", "his", "old", 30_000]]);
  });

  it("DEBT-06 pesos and dollars go apart, and so does each person", () => {
    // Given Juan owes pesos and dollars, and Caro pesos
    const dollars = expense("dollars", "2027-01-01", 0, [share("juan", 100)], { amount: money(100, "USD"), pesosCents: 15_000_000 });
    const caro = expense("caro", "2026-12-30", 5_000, [share("caro", 5_000)]);
    const back = expense("back", "2027-01-20", -20_000, [share("juan", -20_000, true)]);
    // When Juan gives back $20.000
    const data = { expenses: [dollars, caro, dinner, back] };
    // Then only the debt of Juan in pesos goes down
    expect(totalsOf(debtsOf({ ...data, debts: [] }).items)).toEqual([
      { personId: "caro", theirs: { ARS: 500_000, USD: 0 }, his: { ARS: 0, USD: 0 } },
      { personId: "juan", theirs: { ARS: 0, USD: 10_000 }, his: { ARS: 0, USD: 0 } },
    ]);
  });

  it("DEBT-06 what somebody gives back in excess, he owes", () => {
    const back = expense("back", "2027-01-20", -25_000, [share("juan", -25_000, true)]);
    expect(left({ expenses: [dinner, back] })).toEqual([["juan", "his", "back", 5_000]]);
  });

  it("DEBT-06 whatever is loaded, no cent is lost", () => {
    // Given many invented loans and payments with one person
    for (let n = 1; n <= 200; n++) {
      const amounts = Array.from({ length: 6 }, (_, k) => ((n * 7919 + k * 104_729) % 99_991) + 1);
      const expenses = amounts.map((cents, k) => {
        const signed = k % 2 ? -cents : cents;
        return { ...expense(`e${k}`, `2027-01-${10 + k}`, 0, [{ personId: "juan", cents: signed, settles: k % 3 === 1, debtId: null }]), amount: { cents: signed, currency: "ARS" as const }, pesosCents: signed };
      });
      // Then what they owe minus what he owes is the sum of what moved, and every expense counts whole
      const [total] = totalsOf(debtsOf({ expenses, debts: [] }).items);
      expect((total?.theirs.ARS ?? 0) - (total?.his.ARS ?? 0)).toBe(expenses.reduce((sum, { pesosCents }) => sum + (pesosCents ?? 0), 0));
      for (const { parts, pesosCents } of withParts(expenses, [], "debt")) expect(parts.reduce((sum, one) => sum + one.pesosCents, 0)).toBe(pesosCents);
    }
  });
});

describe("DEBT-07 what he buys with the card of somebody else", () => {
  const cards = [{ id: "ana-card", ownerId: "ana", dates: [{ from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: null }] }];
  const shoes = { ...expense("shoes", "2027-01-10", 60_000, []), categoryId: "out", payment: { method: "card" as const, cardId: "ana-card" }, installments: 3 };
  const paymentsWith = (marks: Parameters<typeof paymentsOf>[0]["marks"]) => paymentsOf({ cards, expenses: [shoes], recurring: [], charges: [], marks, until: "2027-06", rate: null });

  it("DEBT-07 it goes down with each payment he marks", () => {
    // Given $60.000 in 3 instalments with the card of Ana
    expect(cardDebtsOf(paymentsWith([]), cards, "2027-01-15")).toMatchObject([{ personId: "ana", side: "his", leftCents: 6_000_000 }]);
    // When he marks the first one
    const mark = { id: "m", version: 1, cardId: "ana-card", recurringId: null, month: "2027-01", currency: "ARS" as const, paidOn: "2027-02-05", pesosCents: null };
    // Then $40.000 are left
    expect(cardDebtsOf(paymentsWith([mark]), cards, "2027-02-06")).toMatchObject([{ personId: "ana", leftCents: 4_000_000 }]);
  });

  it("DEBT-07 what repeats is owed once its statement closed, and his own cards are not a debt", () => {
    // Given a subscription on that card, which has no end
    const music = { id: "music", detail: "Música", categoryId: "out", payment: { method: "card" as const, cardId: "ana-card" }, currency: "ARS" as const, day: null, fromMonth: "2027-01", untilMonth: null, amounts: [{ from: "2027-01", cents: 500_000 }] };
    const payments = paymentsOf({ cards, expenses: [], recurring: [music], charges: [], marks: [], until: "2027-12", rate: null });
    // Then he owes only the statements that closed
    expect(cardDebtsOf(payments, cards, "2027-02-26")).toMatchObject([{ leftCents: 1_000_000 }]);
    expect(cardDebtsOf(payments, [{ id: "ana-card", ownerId: null }], "2027-02-26")).toEqual([]);
  });
});

describe("DEBT-08 what was owed before", () => {
  it("DEBT-08 it moves no money until it comes back", () => {
    // Given $40.000 that Juan owes since October
    const before = debt("before", "juan", 40_000, { side: "theirs", date: "2026-10-01" });
    expect(left({ debts: [before] })).toEqual([["juan", "theirs", "before", 40_000]]);
    expect(spent([], [before])).toEqual({ out: 0, debt: 0 });
    // When Juan gives it back
    const back = expense("back", "2027-01-20", -40_000, [share("juan", -40_000, true)]);
    // Then it subtracts from Deuda
    expect(left({ debts: [before], expenses: [back] })).toEqual([]);
    expect(spent([back], [before])).toEqual({ out: 0, debt: -40_000 });
  });
});

describe("EXP-05, EXP-07 splitting an expense", () => {
  const shares = [share("juan", 20_000), share("caro", 20_000)];

  it("EXP-05 his part counts in its category, and the others in Deuda", () => {
    // Given a dinner of $60.000 in which Juan and Caro owe $20.000 each
    const dinner = expense("dinner", "2027-01-10", 60_000, shares, { categoryId: "out" });
    // Then each part is where it belongs
    expect(spent([dinner])).toEqual({ out: 20_000, debt: 40_000 });
    expect(left({ expenses: [dinner] })).toEqual([["juan", "theirs", "dinner", 20_000], ["caro", "theirs", "dinner", 20_000]]);
  });

  it("EXP-05 if he owes that person something else, the dinner does not pay it", () => {
    // Given $50.000 he owes Juan, of Salidas
    const dinner = expense("dinner", "2027-01-20", 40_000, [share("juan", 20_000)], { categoryId: "out" });
    const debts = [debt("ticket", "juan", 50_000, { categoryId: "out" })];
    // Then there are two debts, one on each side
    expect(left({ expenses: [dinner], debts })).toEqual([["juan", "his", "ticket", 50_000], ["juan", "theirs", "dinner", 20_000]]);
    expect(spent([dinner], debts)).toEqual({ out: 20_000, debt: 20_000 });
  });

  it("EXP-07 with a card, they owe it from the first day and it counts when he pays the statement", () => {
    // Given the same dinner with a card that closes on the 25th and is due on the 5th
    const cards = [{ id: "azul", dates: [{ from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: null }] }];
    const dinner = expense("dinner", "2027-01-10", 60_000, shares, { categoryId: "out", payment: { method: "card", cardId: "azul" } });
    const payments = paymentsOf({ cards, expenses: withParts([dinner], [], "debt"), recurring: [], charges: [], marks: [], until: "2027-06", rate: null });
    const inMonth = (from: string, to: string) => countedIn(payments, { from, to, months: [], chargesId: "charges" }).map(({ categoryId, pesosCents }) => [categoryId, pesosCents / 100]);
    // Then January counts nothing, February everything, and the statement still has one purchase
    expect(left({ expenses: [dinner] })).toHaveLength(2);
    expect(spent([dinner])).toEqual({ out: 0, debt: 0 });
    expect(inMonth("2027-01-04", "2027-02-03")).toEqual([]);
    expect(inMonth("2027-02-04", "2027-03-03")).toEqual([["out", 20_000], ["debt", 40_000]]);
    expect(payments[0]?.lines).toHaveLength(1);
  });

  it("EXP-05 in dollars, the parts are worth the whole expense in pesos", () => {
    // Given US$ 10 at $1.000,01, split between three
    const taxi = expense("taxi", "2027-01-10", 0, [{ ...share("juan", 0), cents: 333 }, { ...share("caro", 0), cents: 333 }], { categoryId: "out", amount: money(10, "USD"), pesosCents: 1_000_010 });
    // Then no cent is lost
    const [{ parts } = { parts: [] }] = withParts([taxi], [], "debt");
    expect(parts.reduce((sum, { pesosCents }) => sum + pesosCents, 0)).toBe(1_000_010);
    expect(parts.find(({ categoryId }) => categoryId === "debt")?.pesosCents).toBe(666_006);
  });
});

describe("EXP-06 a refund", () => {
  it("EXP-06 it lowers the expense in its category", () => {
    const jacket = expense("jacket", "2027-01-10", 60_000, [], { categoryId: "out" });
    const refund = expense("refund", "2027-01-20", -40_000, [], { categoryId: "out" });
    expect(spent([jacket, refund])).toEqual({ out: 20_000, debt: 0 });
  });

  it("EXP-06 to the card, it goes down in the statement it enters", () => {
    // Given a purchase and its refund, in two statements
    const cards = [{ id: "azul", dates: [{ from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: null }] }];
    const payment = { method: "card" as const, cardId: "azul" };
    const expenses = [expense("jacket", "2027-01-10", 60_000, [], { payment }), expense("refund", "2027-02-10", -40_000, [], { payment })];
    const payments = paymentsOf({ cards, expenses, recurring: [], charges: [], marks: [], until: "2027-06", rate: null });
    expect(payments.map(({ month, pesosCents }) => [month, pesosCents / 100])).toEqual([["2027-01", 60_000], ["2027-02", -40_000]]);
  });
});

describe("What he owes, loaded with a phrase", () => {
  const item = { kind: "owed", person: "Pablo", detail: "Le debo a Pablo", amount: { cents: 5_000_000, currency: "ARS" as const }, categoryId: "deuda", date: "2027-01-26", dueOn: "2027-02-20" };

  it("DEBT-04 it goes to the debts, and its detail is only what it was", () => {
    // Given "le debo 50 mil a Pablo", with and without what it was
    // When it goes to the debts
    // Then the detail does not repeat the name
    expect(debtFrom(item)).toEqual({ side: "his", person: "Pablo", detail: null, amount: item.amount, categoryId: "deuda", date: "2027-01-26", dueOn: "2027-02-20" });
    expect(debtFrom({ ...item, detail: "Una entrada" })?.detail).toBe("Una entrada");
  });

  it("LOAD-04 without its amount or the person, it waits with the ones to complete", () => {
    // Given one of them missing, or an expense
    // When it is asked whether it is a debt
    // Then it is not yet
    for (const change of [{ amount: null }, { person: undefined }, { kind: "expense" }]) expect(debtFrom({ ...item, ...change })).toBeNull();
  });
});
