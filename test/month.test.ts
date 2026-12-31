// The numbers of the month and its budget (docs/specs/budget.md, docs/specs/views.md). Given-When-Then. All invented.

import { describe, expect, it } from "vitest";
import { biggest, daysLeft, deviationsOf, groupPaceOf, leftOver, leftToShare, linesOf, nameMonth, paceOf, periodsUntil, periodOf, plusExpenses, suggestionOf } from "../web/rules/month.js";

const pesos = (amount: number) => amount * 100;
const CATEGORIES = [
  { id: "salidas", name: "Salidas" },
  { id: "citas", name: "Citas", parentId: "salidas" },
  { id: "amigos", name: "Amigos", parentId: "salidas" },
  { id: "super", name: "Súper" },
  { id: "deuda", name: "Deuda", role: "debt" },
];
const spend = (categoryId: string | null, amount: number | null, method: "account" | "cash" | "card" = "account") => ({
  categoryId,
  pesosCents: amount === null ? null : pesos(amount),
  payment: { method },
});
const plan = (categoryId: string, amount: number) => ({ categoryId, cents: pesos(amount), planned: true, ongoing: false, reason: null as string | null });
const adjust = (categoryId: string, amount: number, more: { ongoing?: boolean; reason?: string } = {}) => ({
  ...plan(categoryId, amount),
  planned: false,
  ongoing: more.ongoing ?? false,
  reason: more.reason ?? null,
});
const lines = (estimates: ReturnType<typeof plan>[], expenses: ReturnType<typeof spend>[], categories: object[] = CATEGORIES) =>
  linesOf({ categories: categories as typeof CATEGORIES, estimates, expenses });
const line = (all: ReturnType<typeof lines>, id: string) => all.flatMap((one) => [one, ...one.inside.map((inner) => ({ ...inner, inside: [] as typeof one.inside }))]).find(({ categoryId }) => categoryId === id)!;

describe("The month a day falls in", () => {
  const months = [{ startedOn: "2027-02-05" }, { startedOn: "2027-01-04" }];

  it.each([
    ["2027-01-04", "2027-01-04", "2027-02-04"],
    ["2027-02-04", "2027-01-04", "2027-02-04"],
    ["2027-02-05", "2027-02-05", null],
    ["2027-06-30", "2027-02-05", null],
  ])("BUD-07, BUD-08 %s is in the month that starts on %s and ends on %s", (day, from, to) => {
    // Given two months, the last one still open. When a day is looked for. Then it is in the last one that had started
    expect(periodOf(day, months)).toEqual({ from, to });
  });

  it.each([
    ["2027-01-03", { from: "2027-01-01", to: "2027-01-03" }],
    ["2026-12-15", { from: "2026-12-01", to: "2026-12-31" }],
    ["2028-02-10", { from: "2028-02-01", to: "2028-02-29" }],
  ])("BUD-09 before the first one, %s is in its calendar month, up to where the first one starts", (day, period) => {
    expect(periodOf(day, [{ startedOn: day.startsWith("2028") ? "2028-05-05" : "2027-01-04" }])).toEqual(period);
  });

  it("BUD-09 without any month, everything is by calendar", () => {
    expect(periodOf("2026-12-31", [])).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("Planned, spent and available", () => {
  it("BUD-05, BUD-11 each sub-category has its numbers and the category adds them up", () => {
    // Given Citas and Amigos with their estimates
    // When he spends in both
    const all = lines([plan("citas", 60_000), plan("amigos", 40_000)], [spend("citas", 35_000), spend("citas", 10_000, "cash"), spend("amigos", 50_000)]);
    // Then each one has what is left, and Salidas the sum
    expect(line(all, "citas")).toMatchObject({ original: pesos(60_000), adjusted: pesos(60_000), spent: pesos(45_000), available: pesos(15_000) });
    expect(line(all, "amigos")).toMatchObject({ available: pesos(-10_000) });
    expect(line(all, "salidas")).toMatchObject({ original: pesos(100_000), adjusted: pesos(100_000), spent: pesos(95_000), available: pesos(5_000) });
  });

  it("BUD-04, BUD-05 an adjustment changes the adjusted plan and never the original", () => {
    // Given an estimate adjusted twice, and one added in the middle of the month
    const all = lines([plan("citas", 60_000), adjust("citas", 80_000), adjust("citas", 75_000, { reason: "cumpleaños" }), adjust("super", 20_000)], []);
    // Then the last one is the adjusted plan, and the added one had no original
    expect(line(all, "citas")).toMatchObject({ original: pesos(60_000), adjusted: pesos(75_000), reason: "cumpleaños" });
    expect(line(all, "super")).toMatchObject({ original: null, adjusted: pesos(20_000), available: pesos(20_000) });
    expect(line(all, "salidas")).toMatchObject({ original: pesos(60_000), adjusted: pesos(75_000) });
  });

  it("BUD-12 what goes straight to a category with sub-categories has a line apart", () => {
    // Given an expense and an estimate in Salidas itself
    const all = lines([plan("salidas", 10_000), plan("citas", 60_000)], [spend("salidas", 4_000)]);
    // Then they are in "sin detallar", the last line inside, and add to the category
    expect(line(all, "salidas").inside.at(-1)).toMatchObject({ categoryId: "salidas", undetailed: true, adjusted: pesos(10_000), spent: pesos(4_000) });
    expect(line(all, "salidas")).toMatchObject({ adjusted: pesos(70_000), spent: pesos(4_000) });
  });

  it("BUD-12 without an expense nor an estimate there, that line does not exist, nor in a category without sub-categories", () => {
    const all = lines([plan("citas", 60_000)], [spend("super", 5_000)]);
    expect(line(all, "salidas").inside.map(({ categoryId }) => categoryId)).toEqual(["citas", "amigos"]);
    expect(line(all, "super").inside).toEqual([]);
  });

  it("BUD-17 a purchase with a card does not count, and what is given back subtracts", () => {
    const all = lines([plan("super", 100_000)], [spend("super", 30_000), spend("super", 90_000, "card"), spend("super", -5_000)]);
    expect(line(all, "super")).toMatchObject({ spent: pesos(25_000), available: pesos(75_000) });
  });

  it("BUD-05 what has no category yet is in a line of its own, and what has no amount adds nothing", () => {
    const all = lines([], [spend(null, 7_000), spend("super", null)]);
    expect(all.at(-1)).toMatchObject({ categoryId: null, spent: pesos(7_000), adjusted: null, available: null });
    expect(line(all, "super").spent).toBe(0);
  });

  it("VIEW-07 an archived category is only there if that month had something in it", () => {
    // Given Amigos and Súper archived, with an expense of that month only in Amigos
    const archived = CATEGORIES.map((one) => (["amigos", "super"].includes(one.id) ? { ...one, archivedAt: "2027-02-01T00:00:00.000Z" } : one));
    const all = lines([], [spend("amigos", 1_000)], archived);
    expect(line(all, "amigos").spent).toBe(pesos(1_000));
    expect(line(all, "super")).toBeUndefined();
  });

  it("VIEW-07 an archived sub-category with expenses is still inside its category, archived with it", () => {
    // Given Salidas archived, which archives what it has inside
    const archived = CATEGORIES.map((one) => (one.id === "salidas" || one.parentId ? { ...one, archivedAt: "2027-02-01T00:00:00.000Z" } : one));
    const all = lines([], [spend("amigos", 1_000)], archived);
    expect(line(all, "salidas")).toMatchObject({ spent: pesos(1_000), inside: [{ categoryId: "amigos" }] });
  });

  it("BUD-11 whatever he spends and plans, the categories add up to everything", () => {
    // Given many invented months
    let seed = 7;
    const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    const ids = [...CATEGORIES.map(({ id }) => id), null];
    for (let round = 0; round < 200; round++) {
      const expenses = Array.from({ length: random(12) }, () => spend(ids[random(ids.length)]!, random(50_000) - 5_000));
      const estimates = CATEGORIES.filter(() => random(2)).map(({ id }) => plan(id, random(90_000)));
      // When they are shared out in lines
      const all = lines(estimates, expenses);
      // Then nothing is lost nor counted twice
      const total = (of: (one: { spent: number; adjusted: number | null }) => number) => all.reduce((sum, one) => sum + of(one), 0);
      expect(total(({ spent }) => spent)).toBe(expenses.reduce((sum, { pesosCents }) => sum + pesosCents!, 0));
      expect(total(({ adjusted }) => adjusted ?? 0)).toBe(estimates.reduce((sum, { cents }) => sum + cents, 0));
      for (const one of all.filter(({ inside }) => inside.length)) {
        expect(one.spent).toBe(one.inside.reduce((sum, { spent }) => sum + spent, 0));
      }
    }
  });
});

describe("Building the budget", () => {
  const previous = (estimates: ReturnType<typeof plan>[], expenses: ReturnType<typeof spend>[]) => suggestionOf(line(lines(estimates, expenses), "citas"));

  it("BUD-10 it suggests what he spent, and if he spent nothing, what he had estimated", () => {
    expect(previous([plan("citas", 50_000)], [spend("citas", 64_000)])).toBe(pesos(64_000));
    expect(previous([plan("citas", 50_000)], [])).toBe(pesos(50_000));
    expect(previous([], [])).toBeNull();
  });

  it("BUD-10 if he was given back more than he spent, it suggests the estimate", () => {
    expect(previous([plan("citas", 50_000)], [spend("citas", -2_000)])).toBe(pesos(50_000));
  });

  it("BUD-04 an adjustment from now on is what it suggests, and one only for that month is not", () => {
    // Given he raised it from now on, and later only for that month
    const estimates = [plan("citas", 50_000), adjust("citas", 70_000, { ongoing: true }), adjust("citas", 95_000)];
    // Then the next month starts from the one that was from now on
    expect(previous(estimates, [spend("citas", 90_000)])).toBe(pesos(70_000));
    expect(previous([plan("citas", 50_000), adjust("citas", 95_000)], [spend("citas", 90_000)])).toBe(pesos(90_000));
  });

  const month = { salaryCents: pesos(1_000_000), incomes: [], cardsCents: pesos(150_000), savingsCents: pesos(200_000) };

  it("BUD-03, BUD-14 what is left to share out is the example of the spec", () => {
    const all = lines([plan("citas", 60_000), plan("amigos", 40_000), plan("super", 240_000)], []);
    expect(leftToShare({ ...month, cardsCents: null }, all)).toBe(pesos(460_000));
  });

  it("BUD-03 it goes below zero when he plans more than he has", () => {
    expect(leftToShare(month, lines([plan("super", 650_000)], []))).toBe(0);
    expect(leftToShare(month, lines([plan("super", 650_001)], []))).toBe(pesos(-1));
  });

  it("BUD-18 another income raises what is left to share out", () => {
    const bonus = { ...month, incomes: [{ cents: pesos(500_000) }], savingsCents: pesos(500_000) };
    expect(leftToShare(bonus, lines([plan("super", 300_000)], []))).toBe(pesos(550_000));
  });

  it("BUD-19 what was left of a month is what came in minus what went out, whatever he had planned", () => {
    // Given a month with a bonus, where he planned more than he spent
    const all = lines([plan("super", 640_000)], [spend("super", 600_000), spend(null, 10_000), spend("citas", 80_000, "card")]);
    expect(leftOver({ ...month, incomes: [{ cents: pesos(500_000) }] }, all)).toBe(pesos(540_000));
  });
});

describe("Where the spending should be by today", () => {
  const today = (day: string, spent: number, more = {}) => paceOf({ cents: pesos(60_000), spent: pesos(spent), startedOn: "2027-04-05", today: day, ...more });

  it("BUD-15 half way through the month it is half of the estimate", () => {
    // Given a month of 30 days that started on April 5. When it is its 15th day
    expect(today("2027-04-19", 20_000)).toEqual({ expected: pesos(30_000), fast: false });
  });

  it("BUD-15 it is fast only when it is more than 10% above", () => {
    expect(today("2027-04-19", 33_000).fast).toBe(false);
    expect(today("2027-04-19", 33_001).fast).toBe(true);
  });

  it.each([
    ["2027-04-05", 2_000],
    ["2027-05-04", 60_000],
    ["2027-05-20", 60_000],
    ["2027-04-01", 0],
  ])("BUD-15 on %s he should have spent $%i", (day, expected) => {
    // From the first day, which already counts, to the end; if he is paid late, not more than all of it
    expect(today(day, 0).expected).toBe(pesos(expected));
  });

  it("BUD-15 a month that starts on the 31st lasts until the end of a shorter one", () => {
    // January 31 to February 27: 28 days
    expect(today("2027-02-13", 0, { startedOn: "2027-01-31" }).expected).toBe(pesos(30_000));
  });

  it("BUD-16 what is paid all at once has no pace, nor what has no estimate", () => {
    expect(today("2027-04-06", 60_000, { paced: false })).toEqual({ expected: null, fast: false });
    expect(today("2027-04-06", 60_000, { cents: null })).toEqual({ expected: null, fast: false });
  });
});

describe("The bar of a category", () => {
  // Given a month of 30 days in its 15th day
  const when = { startedOn: "2027-04-05", today: "2027-04-19" };
  const pace = (estimates: ReturnType<typeof plan>[], expenses: ReturnType<typeof spend>[], unpaced: string[] = []) =>
    groupPaceOf(line(lines(estimates, expenses), "salidas"), { ...when, categories: CATEGORIES.map((one) => ({ ...one, paced: !unpaced.includes(one.id) })) });

  it("VIEW-04, BUD-15 a category should be where its sub-categories should be", () => {
    expect(pace([plan("citas", 60_000), plan("amigos", 40_000)], [spend("citas", 50_000)])).toEqual({ expected: pesos(50_000), fast: false });
    expect(pace([plan("citas", 60_000), plan("amigos", 40_000)], [spend("citas", 56_000)])).toEqual({ expected: pesos(50_000), fast: true });
  });

  it("VIEW-04, BUD-16 what is paid all at once does not make it look fast nor slow", () => {
    // Given Amigos without a pace, paid in full
    const estimates = [plan("citas", 60_000), plan("amigos", 40_000)];
    expect(pace(estimates, [spend("citas", 30_000), spend("amigos", 40_000)], ["amigos"])).toEqual({ expected: pesos(70_000), fast: false });
    expect(pace(estimates, [spend("citas", 34_000), spend("amigos", 40_000)], ["amigos"]).fast).toBe(true);
    // When nothing inside has a pace, there is no line
    expect(pace(estimates, [spend("amigos", 40_000)], ["amigos", "citas"])).toEqual({ expected: null, fast: false });
    expect(pace([], [spend("citas", 5_000)])).toEqual({ expected: null, fast: false });
  });
});

describe("The name and the length of a month", () => {
  it.each([
    ["2027-01-04", "2027-01"],
    ["2027-01-16", "2027-01"],
    ["2027-01-17", "2027-02"],
    ["2026-12-31", "2027-01"],
    ["2026-12-04", "2026-12"],
  ])("BUD-01 the one that starts on %s is called %s: where most of its days are", (startedOn, month) => {
    expect(nameMonth(startedOn)).toBe(month);
  });

  it("VIEW-04 it says how many days are left until he is likely to be paid again", () => {
    expect(daysLeft("2027-01-04", "2027-01-04")).toBe(31);
    expect(daysLeft("2027-01-04", "2027-02-03")).toBe(1);
    expect(daysLeft("2027-01-04", "2027-02-09")).toBe(0);
  });
});

describe("What was not sent yet", () => {
  it("BUD-06, LOAD-07 the numbers are the same as if the server already had it", () => {
    // Given a month, and one expense of each kind on the phone: a sub-category, a category without them, what goes straight
    // to a category, without a category, and with a card
    const estimates = [plan("citas", 60_000), plan("super", 240_000)];
    const saved = [spend("citas", 21_000)];
    const waiting = [spend("citas", 14_000), spend("super", 5_000), spend("salidas", 3_000), spend(null, 1_000), spend("amigos", 90_000, "card")];
    // Then adding them gives what the rule gives with everything
    expect(plusExpenses(lines(estimates, saved), waiting, CATEGORIES)).toEqual(lines(estimates, [...saved, ...waiting]));
    expect(plusExpenses(lines(estimates, saved), [], CATEGORIES)).toEqual(lines(estimates, saved));
  });
});

describe("The months he can choose in Días", () => {
  it("VIEW-08, BUD-09 they are his, from one payday to the next, and calendar ones before the first", () => {
    // Given that he was paid on December 10 and on January 8
    const months = [{ startedOn: "2027-01-08" }, { startedOn: "2026-12-10" }];
    // When it is January 20
    expect(periodsUntil("2027-01-20", months, 4)).toEqual([
      { from: "2027-01-08", to: null, isHis: true },
      { from: "2026-12-10", to: "2027-01-07", isHis: true },
      { from: "2026-12-01", to: "2026-12-09", isHis: false },
      { from: "2026-11-01", to: "2026-11-30", isHis: false },
    ]);
  });

  it("BUD-09 without any month of his they are all calendar ones", () => {
    expect(periodsUntil("2028-03-05", [], 3).map(({ from, to }) => [from, to])).toEqual([["2028-03-01", "2028-03-31"], ["2028-02-01", "2028-02-29"], ["2028-01-01", "2028-01-31"]]);
  });
});

describe("What he sees in Mes", () => {
  it("VIEW-02 the deviations are what he went over, what had no estimate and what he adjusted", () => {
    // Given one of each, and one that went as planned
    const all = lines(
      [plan("citas", 60_000), plan("amigos", 40_000), adjust("super", 300_000, { reason: "cosas para la casa" }), plan("super", 240_000)].sort((a, b) => Number(b.planned) - Number(a.planned)),
      [spend("citas", 75_000), spend("amigos", 40_000), spend("salidas", 3_000), spend("super", 10_000)],
    );
    const { over, unplanned, adjusted } = deviationsOf(all);
    // Then the sub-categories are in their list, not the category that contains them
    expect(over.map(({ categoryId, available }) => [categoryId, available])).toEqual([["citas", pesos(-15_000)]]);
    expect(unplanned.map(({ categoryId, undetailed, spent }) => [categoryId, undetailed, spent])).toEqual([["salidas", true, pesos(3_000)]]);
    expect(adjusted.map(({ categoryId, original, adjusted: now, reason }) => [categoryId, original, now, reason])).toEqual([["super", pesos(240_000), pesos(300_000), "cosas para la casa"]]);
  });

  it("VIEW-02 the one he went over the most is first, and an adjustment back to the same amount is not a deviation", () => {
    const all = lines([plan("citas", 10_000), plan("super", 10_000), adjust("super", 12_000), adjust("super", 10_000)], [spend("citas", 11_000), spend("super", 15_000)]);
    expect(deviationsOf(all).over.map(({ categoryId }) => categoryId)).toEqual(["super", "citas"]);
    expect(deviationsOf(all).adjusted).toEqual([]);
  });

  it("VIEW-06 where he spends the most, compared with the previous month, without debts", () => {
    // Given two months
    const before = lines([], [spend("super", 230_000), spend("citas", 64_000)]);
    const now = lines([], [spend("super", 200_000), spend("citas", 90_000), spend("amigos", 130_000), spend("deuda", 500_000)]);
    // Then the categories go from more to less, the same as their sub-categories, each one with what it was before
    expect(biggest(now, before, CATEGORIES)).toMatchObject([
      { categoryId: "salidas", spent: pesos(220_000), before: pesos(64_000), inside: [{ categoryId: "amigos", spent: pesos(130_000), before: 0 }, { categoryId: "citas", spent: pesos(90_000), before: pesos(64_000) }] },
      { categoryId: "super", spent: pesos(200_000), before: pesos(230_000), inside: [] },
    ]);
  });
});

describe("Cards and recurring expenses inside the budget", () => {
  const pay = (categoryId: string | null, amount: number, paid: boolean) => ({ categoryId, pesosCents: pesos(amount), paid });
  const withPayments = (estimates: ReturnType<typeof plan>[], expenses: ReturnType<typeof spend>[], payments: ReturnType<typeof pay>[]) =>
    linesOf({ categories: CATEGORIES, estimates, expenses, payments });
  const pace = (of: ReturnType<typeof line>, today: string) => groupPaceOf(of, { startedOn: "2027-02-01", today, categories: CATEGORIES });

  it("BUD-20, BUD-22 the estimate includes them: what is left has the spent and the committed subtracted", () => {
    // Given $100.000 in Amigos, with an instalment of $30.000 to pay
    const all = withPayments([plan("amigos", 100_000)], [spend("amigos", 10_000)], [pay("amigos", 30_000, false)]);
    // When he looks at it. Then $60.000 are left, and the category says the same
    expect(line(all, "amigos")).toMatchObject({ spent: pesos(10_000), committed: pesos(30_000), available: pesos(60_000) });
    expect(line(all, "salidas")).toMatchObject({ spent: pesos(10_000), committed: pesos(30_000), available: pesos(60_000) });
  });

  it("BUD-22 paying it moves it from committed to spent, and nothing else changes", () => {
    const before = withPayments([plan("super", 100_000)], [spend("super", 10_000)], [pay("super", 30_000, false)]);
    const after = withPayments([plan("super", 100_000)], [spend("super", 10_000)], [pay("super", 30_000, true)]);
    expect(line(after, "super")).toMatchObject({ spent: pesos(40_000), committed: 0, available: line(before, "super").available });
    expect(pace(line(after, "super"), "2027-02-14")).toEqual(pace(line(before, "super"), "2027-02-14"));
  });

  it("BUD-22 a committed amount in a category without an estimate is seen", () => {
    const all = withPayments([], [], [pay("super", 30_000, false), pay(null, 5_000, false)]);
    expect(line(all, "super")).toMatchObject({ adjusted: null, spent: 0, committed: pesos(30_000), available: null });
    expect(all.at(-1)).toMatchObject({ categoryId: null, committed: pesos(5_000) });
  });

  it("BUD-22 'vas rápido' only looks at the rest", () => {
    // Given $100.000 with $30.000 in an instalment, half way through February. He should have spent $35.000 of the $70.000
    const at = (amount: number) => pace(line(withPayments([plan("super", 100_000)], [spend("super", amount)], [pay("super", 30_000, false)]), "super"), "2027-02-14");
    // When he spent $38.000 it is not fast; $40.000 is
    expect(at(38_000)).toEqual({ expected: pesos(65_000), fast: false });
    expect(at(40_000)).toEqual({ expected: pesos(65_000), fast: true });
  });

  it("BUD-22 if what is committed is more than the estimate, any daily expense is fast and none is not", () => {
    const at = (amount: number) => pace(line(withPayments([plan("super", 20_000)], [spend("super", amount)], [pay("super", 30_000, false)]), "super"), "2027-02-14").fast;
    expect([at(0), at(100)]).toEqual([false, true]);
  });

  it("BUD-21 it suggests what is committed if it is more", () => {
    // Given that in January he spent $20.000 in Ropa. When an instalment of $30.000 is due in February. Then it suggests $30.000
    const january = line(lines([], [spend("super", 20_000)]), "super");
    expect(suggestionOf(january, pesos(30_000))).toBe(pesos(30_000));
    expect(suggestionOf(january, pesos(10_000))).toBe(pesos(20_000));
    expect(suggestionOf(line(lines([], []), "super"), pesos(30_000))).toBe(pesos(30_000));
    expect(suggestionOf(line(lines([], []), "super"), 0)).toBeNull();
  });

  it("BUD-20 the cards the app calculates are not subtracted apart", () => {
    // Given $1.000.000 and Salidas at $100.000, with $30.000 of them on a card
    const all = withPayments([plan("amigos", 100_000)], [], [pay("amigos", 30_000, false)]);
    const money = { salaryCents: pesos(1_000_000), incomes: [], savingsCents: 0 };
    // When it is shared out. Then $900.000 are left; an amount apart would be subtracted
    expect(leftToShare({ ...money, cardsCents: null }, all)).toBe(pesos(900_000));
    expect(leftToShare({ ...money, cardsCents: pesos(30_000) }, all)).toBe(pesos(870_000));
  });
});
