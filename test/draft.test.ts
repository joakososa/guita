// What is about to be saved: the phrase plus what he corrected by hand (docs/specs/loading.md, dollars.md), and how money
// is written (docs/design.md). Given-When-Then. Everything is invented.

import { describe, expect, it } from "vitest";
import { valuesOf } from "../web/rules/draft.js";
import { readFigures } from "../web/rules/phrase.js";
import { dayName, daysIn, money, monthsUntil } from "../web/lib/format.js";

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

  it("DAY-05 the months go back past the end of the year, with all their days", () => {
    // Given January
    // When the previous months and the days of a February are asked for
    // Then December is of the previous year, and leap years have 29 days
    expect(monthsUntil("2027-01", 3)).toEqual(["2027-01", "2026-12", "2026-11"]);
    expect([daysIn("2027-02").at(-1), daysIn("2028-02").at(-1), daysIn("2027-12").length]).toEqual(["2027-02-28", "2028-02-29", 31]);
  });

  it("each day is called as he would", () => {
    // Given that today is Friday 15/1/2027
    // When some days are named
    // Then they are close to how he says them
    expect(["2027-01-15", "2027-01-14", "2027-01-11", "2026-12-31"].map((day) => dayName(day, "2027-01-15"))).toEqual(["hoy", "ayer", "lun 11/1", "jue 31/12"]);
  });
});
