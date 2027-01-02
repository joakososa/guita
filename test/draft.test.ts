// What is about to be saved: the phrase plus what he corrected by hand (docs/specs/loading.md, dollars.md), and how money
// is written (docs/design.md). Given-When-Then. Everything is invented.

import { describe, expect, it } from "vitest";
import { debtKindOf, valuesOf } from "../web/rules/draft.js";
import { readFigures } from "../web/rules/phrase.js";
import { dayName, daysBetween, money, monthsBetween } from "../web/lib/format.js";

const context = {
  today: "2027-01-15",
  categories: [
    { id: "amigos", name: "Amigos" },
    { id: "super", name: "Súper" },
    { id: "deuda", name: "Deuda", role: "debt" as const },
  ],
  cards: [{ id: "ciudad", name: "Ciudad" }],
  learned: { phrases: {}, words: { pollo: "amigos" } },
  dollar: { cents: 150_000, source: "bancor" as const, day: "2027-01-15" },
};
const values = (text: string, changes = {}, expense = null as never) => valuesOf({ text, changes, expense }, context);

describe("What he corrected by hand", () => {
  it("LOAD-02 his corrections win over the phrase, one by one", () => {
    // Given a phrase and a corrected category
    // When it is put together
    const result = values("14 mil pollo", { categoryId: "super" });
    // Then the category is his, and the rest is from the phrase
    expect(result).toMatchObject({ detail: "Pollo", categoryId: "super", categoryFrom: null, amount: { cents: 1_400_000, currency: "ARS" }, missing: [] });
  });

  it.each([
    ["20 curso", { currency: "USD" }, { cents: 2_000, currency: "USD" }],
    ["20 dólares curso", { currency: "ARS" }, { cents: 2_000, currency: "ARS" }],
    ["14 mil pollo", { currency: "USD" }, { cents: 1_400_000, currency: "USD" }],
    ["3 cuotas de 20 zapatillas", { currency: "USD" }, { cents: 6_000, currency: "USD" }],
    ["20 curso", { currency: "USD", cents: 2_550 }, { cents: 2_550, currency: "USD" }],
  ])("LOAD-02 the currency of '%s' changed to %o", (text, changes, amount) => {
    // Given a phrase and the currency he chose
    // When it is put together
    // Then 20 dollars are 20, not 20 thousand
    expect(values(text, changes).amount).toEqual(amount);
  });

  it("LOAD-08 passing it to an account payment leaves one instalment, and to a card asks which", () => {
    // Given a phrase with instalments
    // When he corrects how he paid
    // Then the instalments follow
    expect(values("60 mil zapatillas 3 cuotas tarjeta ciudad", { payment: { method: "account" } }).installments).toBe(1);
    expect(values("60 mil zapatillas 3 cuotas").missing).toContain("card");
  });

  it("PHR-12 correcting the amount of what he was given back keeps it as given back", () => {
    // Given money that comes back
    // When he corrects the amount
    // Then it still subtracts
    expect(values("Persona me devolvió 15 mil", { cents: 1_200_000 }).amount).toEqual({ cents: -1_200_000, currency: "ARS" });
  });

  it("PHR-12 what he owes stays to complete", () => {
    // Given what he owes
    // When it is put together
    // Then it is of that kind
    expect(values("le debo 30 mil a Persona")).toMatchObject({ kind: "owed", missing: ["debt"] });
  });
});

describe("With somebody", () => {
  const people = [
    { name: "Caro", isOwed: false, categoryId: null, owesHim: true },
    { name: "Pablo", isOwed: true, categoryId: "amigos", owesHim: false },
  ];
  const withPeople = (text: string, changes = {}, expense = null as never) => valuesOf({ text, changes, expense }, { ...context, people });
  const share = (person: string, cents: number, settles = false) => ({ person, cents, settles, debtId: null });

  it.each([
    ["le presté 30 mil a Juan", 3_000_000, share("Juan", 3_000_000), "lent", "deuda"],
    ["Caro me devolvió 10 mil", -1_000_000, share("Caro", -1_000_000, true), "returned", "deuda"],
    ["Ana me prestó 50 mil", -5_000_000, share("Ana", -5_000_000), "borrowed", "deuda"],
    ["le pagué 50 mil a Pablo", 5_000_000, share("Pablo", 5_000_000, true), "paid", "amigos"],
  ])("DEBT-01, DEBT-02, DEBT-04 %s", (text, cents, expected, kind, categoryId) => {
    // Given money that moves because of a debt
    // When it is put together
    const result = withPeople(text);
    // Then all of it is with that person, and what he owed goes to its category
    expect(result).toMatchObject({ amount: { cents }, shares: [expected], categoryId, missing: [], owesNothing: null });
    expect(debtKindOf(result)).toBe(kind);
  });

  it("DEBT-02 what somebody who owes him nothing gives back is not a new debt", () => {
    // Given a loan from before Debts, which is not there
    // When Juan gives it back
    // Then it only lowers Deuda, as before
    expect(withPeople("Juan me devolvió 15 mil")).toMatchObject({ amount: { cents: -1_500_000 }, categoryId: "deuda", shares: [], owesNothing: "Juan", missing: [] });
  });

  it("PHR-14, LOAD-02 if he corrects the amount, the equal parts follow it and the ones he said stay", () => {
    // Given expenses that are split, and a loan
    const sharesIn = (text: string, cents: number) => withPeople(text, { cents }).shares.map((one) => one.cents);
    // When he corrects the amount
    // Then
    expect(sharesIn("60 mil cena entre 3 con Juan y Caro", 5_000_000)).toEqual([1_666_666, 1_666_666]);
    expect(sharesIn("60 mil cena, 10 mil Juan y 15 mil Caro", 5_000_000)).toEqual([1_000_000, 1_500_000]);
    expect(sharesIn("le presté 30 mil a Caro", 2_500_000)).toEqual([2_500_000]);
  });

  it("EXP-05 the parts he entered win over the phrase, and he can take them out", () => {
    // Given a phrase with two parts
    const text = "60 mil cena entre 3 con Juan y Caro, amigos";
    expect(debtKindOf(withPeople(text))).toBeNull();
    // When he corrects them by hand
    // Then they are his
    expect(withPeople(text, { shares: [share("Ana", 500_000)] }).shares).toEqual([share("Ana", 500_000)]);
    expect(withPeople(text, { shares: [] })).toMatchObject({ shares: [], categoryId: "amigos" });
  });

  it("DEBT-04, DEBT-05 what he owes is complete with its amount, and keeps its category and its date", () => {
    // Given what he owes, with a category and a date
    const result = withPeople("le debo 50 mil a Pablo para el 20/2, amigos");
    // When it is put together
    // Then it only needs the amount, also in dollars without a rate
    expect(result).toMatchObject({ kind: "owed", owed: { person: "Pablo", dueOn: "2027-02-20" }, categoryId: "amigos", shares: [], missing: [] });
    expect(withPeople("le debo a Pablo")).toMatchObject({ owed: { person: "Pablo", dueOn: null }, categoryId: "deuda", missing: ["amount"] });
    expect(valuesOf({ text: "le debo 20 dólares a Pablo", changes: {}, expense: null }, { ...context, people, dollar: null }).missing).toEqual([]);
    // And his corrections win
    expect(withPeople("le debo 50 mil a Pablo para el 20/2", { person: "Ana", dueOn: null, categoryId: "super" })).toMatchObject({ kind: "owed", owed: { person: "Ana", dueOn: null }, categoryId: "super" });
  });

  it("LOAD-05, DEBT-04 what he owes and was waiting says to whom, and if not, it asks", () => {
    // Given two saved to complete, one of them without its phrase
    const saved = { kind: "owed", detail: "Le debo a Pablo", amount: null, rate: null, categoryId: "deuda", date: "2027-01-10", payment: { method: "account" }, installments: 1, shares: [] };
    const values = (phrase: string, changes = {}) => withPeople("", { cents: 5_000_000, ...changes }, { ...saved, phrase } as never);
    // When he says how much it was
    // Then only the second one needs the person
    expect(values("le debo a Pablo")).toMatchObject({ owed: { person: "Pablo" }, missing: [] });
    expect(values("")).toMatchObject({ owed: null, missing: ["debt"] });
    expect(values("", { person: "Pablo" })).toMatchObject({ owed: { person: "Pablo" }, missing: [] });
  });

  it("LOAD-05, DEBT-02 what was saved without its amount still knows with whom it was", () => {
    // Given what Caro gave back, saved to complete
    const saved = { kind: "expense", phrase: "Caro me devolvió", detail: "Me devolvió Caro", amount: null, rate: null, categoryId: "deuda", date: "2027-01-15", payment: { method: "account" }, installments: 1, shares: [] } as never;
    // When he says how much it was
    // Then it comes in, and it is with her
    expect(withPeople("", { cents: 1_000_000 }, saved)).toMatchObject({ amount: { cents: -1_000_000 }, shares: [share("Caro", -1_000_000, true)] });
  });
});

describe("Dollars", () => {
  it("USD-01 it takes the rate of the day and shows its value in pesos", () => {
    // Given 20 dollars and the rate of the day
    // When it is put together
    // Then it is worth $30.000
    expect(values("20 dólares curso", { categoryId: "super" })).toMatchObject({ rate: context.dollar, pesosCents: 3_000_000, missing: [] });
  });

  it("USD-04 the rate he set wins, and in pesos there is none", () => {
    // Given a rate set by hand
    const rate = { cents: 160_000, source: "manual", day: "2027-01-15" };
    // When it is put together in dollars and in pesos
    // Then it only counts in dollars
    expect(values("20 dólares curso", { rate }).pesosCents).toBe(3_200_000);
    expect(values("14 mil pollo", { rate }).rate).toBeNull();
  });

  it("USD-03 without any rate, it asks for it", () => {
    // Given that there was never a rate
    // When it is put together
    // Then that is what is missing
    expect(valuesOf({ text: "20 dólares pollo", changes: {}, expense: null }, { ...context, dollar: null })).toMatchObject({ rate: null, pesosCents: null, missing: ["rate"] });
  });
});

describe("An expense already saved", () => {
  const expense = {
    kind: "expense" as const,
    detail: "Curso",
    amount: { cents: 2_000, currency: "USD" as const },
    rate: { cents: 140_000, source: "ciudad" as const, day: "2026-12-01" },
    categoryId: "super",
    date: "2026-12-01",
    payment: { method: "card" as const, cardId: "ciudad" },
    installments: 3,
  };

  it("MOV-01 only what he changes changes, and its rate stays", () => {
    // Given an expense of another day
    // When he changes its detail
    const result = valuesOf({ text: "ignored 99 mil", changes: { detail: "Curso de cocina" }, expense }, context);
    // Then the phrase is not read again, and the rate is the one it had
    expect(result).toMatchObject({ ...expense, detail: "Curso de cocina", pesosCents: 2_800_000 });
  });

  it("MOV-01 passing it from pesos to dollars takes the rate of the day", () => {
    // Given an expense in pesos
    const inPesos = { ...expense, amount: { cents: 2_000, currency: "ARS" as const }, rate: null };
    // When he says it was in dollars
    // Then it uses the same figure and the rate of the day
    expect(valuesOf({ text: "", changes: { currency: "USD" }, expense: inPesos }, context)).toMatchObject({ amount: { cents: 2_000, currency: "USD" }, rate: context.dollar });
  });
});

describe("Figures", () => {
  it.each([
    [1_400_000, "ARS", "$14.000"],
    [1_400_050, "ARS", "$14.000,50"],
    [-400_000, "ARS", "−$4.000"],
    [2_000, "USD", "US$ 20"],
    [1_299, "USD", "US$ 12,99"],
  ] as const)("%i cents of %s are written %s", (cents, currency, text) => {
    expect(money(cents, currency)).toBe(text);
  });

  it.each([
    ["14.000", 1_400_000],
    ["$ 14.000,50", 1_400_050],
    ["14", 1_400],
    ["12,99", 1_299],
    ["", null],
    ["abc", null],
    ["0", null],
  ])("LOAD-02 what he types as an amount, '%s', is taken literally", (text, cents) => {
    // Given what he types in the amount
    // When it is read
    // Then there are no thousands guessed
    expect(readFigures(text)).toBe(cents);
  });

  it("VIEW-08 the days of a month of his go on past the end of the year and of February", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(daysBetween("2028-02-01", "2028-03-01").slice(-2)).toEqual(["2028-02-29", "2028-03-01"]);
    expect(monthsBetween("2026-12-30", "2027-02-02")).toEqual(["2026-12", "2027-01", "2027-02"]);
  });

  it("each day is called as he would", () => {
    // Given that today is Friday 15/1/2027
    // When some days are named
    // Then they are close to how he says them
    expect(["2027-01-15", "2027-01-14", "2027-01-11", "2026-12-31"].map((day) => dayName(day, "2027-01-15"))).toEqual(["hoy", "ayer", "lun 11/1", "jue 31/12"]);
  });
});
