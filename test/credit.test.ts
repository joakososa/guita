// When each payment is due and in which month it counts (docs/specs/credit.md). Given-When-Then. All invented.

import { describe, expect, it } from "vitest";
import { countsOn, installmentsOf, paymentsOf, statementOf } from "../web/rules/credit.js";

const pesos = (amount: number) => amount * 100;

/** The card of the example of the spec: it closes on the 25th, is due on the 5th, and its dollars are paid on the 28th. */
const AZUL = { id: "azul", dates: [{ from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: 28 as number | null }] };
const buy = (id: string, spentOn: string, amount: number, installments = 1, more: object = {}) => ({
  id,
  detail: id,
  categoryId: "ropa",
  date: spentOn,
  amount: { cents: pesos(amount), currency: "ARS" as "ARS" | "USD" },
  pesosCents: pesos(amount),
  payment: { method: "card" as const, cardId: "azul", installments },
  ...more,
});
const inDollars = (id: string, spentOn: string, dollars: number, rate: number, categoryId = "juegos") => ({
  ...buy(id, spentOn, dollars * rate),
  categoryId,
  amount: { cents: dollars * 100, currency: "USD" as const },
});
const repeats = (id: string, amount: number, more: object = {}) => ({
  id,
  detail: id,
  categoryId: "casa",
  currency: "ARS" as "ARS" | "USD",
  cardId: null as string | null,
  day: 10 as number | null,
  fromMonth: "2027-01",
  untilMonth: null as string | null,
  amounts: [{ from: "2027-01", cents: pesos(amount) }],
  ...more,
});
const MUSIC = repeats("musica", 10, { cardId: "azul", currency: "USD", day: null });

type Input = Parameters<typeof paymentsOf>[0];
const all = (input: Partial<Input>) =>
  paymentsOf({ cards: [AZUL], expenses: [], recurring: [], charges: [], marks: [], until: "2027-04", rate: { cents: pesos(1500) }, ...input });
const seen = (input: Partial<Input>) => all(input).map(({ dueOn, pesosCents }) => [dueOn, pesosCents / 100]);

describe("The statement a purchase goes into", () => {
  it.each([
    ["2027-01-10", "2027-01-25", "2027-02-05"],
    ["2027-01-25", "2027-01-25", "2027-02-05"],
    ["2027-01-26", "2027-02-25", "2027-03-05"],
    ["2027-12-27", "2028-01-25", "2028-02-05"],
  ])("CRED-02, CRED-09 a purchase of %s closes on %s and is due on %s", (day, closesOn, dueOn) => {
    // Given a card that closes on the 25th. When he buys on a day. Then the closing day still goes into that statement
    expect(statementOf(day, AZUL.dates)).toMatchObject({ closesOn, dueOn });
  });

  it("CRED-02 a card can be due in the same month it closes, and the 31st is the last day of a shorter month", () => {
    // Given one that closes on the 3rd and is due on the 12th, and another that closes on the 31st
    // When he buys. Then each date exists and the due day is the first one after it closes
    expect(statementOf("2027-02-02", [{ from: "2027-01", closingDay: 3, dueDay: 12, dollarsDay: null }])).toMatchObject({ closesOn: "2027-02-03", dueOn: "2027-02-12" });
    expect(statementOf("2027-02-28", [{ from: "2027-01", closingDay: 31, dueDay: 10, dollarsDay: null }])).toMatchObject({ closesOn: "2027-02-28", dueOn: "2027-03-10" });
  });

  it("CRED-02 when he edits the dates, the previous statements keep theirs", () => {
    // Given that from February on it closes on the 20th and is due on the 1st
    const dates = [...AZUL.dates, { from: "2027-02", closingDay: 20, dueDay: 1, dollarsDay: null }];
    // When he looks at a purchase before and one after. Then only the second one changes
    expect(statementOf("2027-01-22", dates)).toMatchObject({ closesOn: "2027-01-25", dueOn: "2027-02-05" });
    expect(statementOf("2027-02-22", dates)).toMatchObject({ closesOn: "2027-03-20", dueOn: "2027-04-01" });
  });

  it("CRED-11 the first dates also hold for what he had bought before setting them", () => {
    expect(statementOf("2026-11-10", AZUL.dates)).toMatchObject({ closesOn: "2026-11-25", dueOn: "2026-12-05" });
  });
});

describe("Instalments", () => {
  it("CRED-13 the cents left go in the first one", () => {
    expect(installmentsOf(10_000, 3)).toEqual([3334, 3333, 3333]);
  });

  it("CRED-13 whatever the amount, they add up to the total", () => {
    // Given 300 invented purchases. When they are divided. Then nothing is lost, and no two differ by more than the cents left
    for (let n = 0; n < 300; n++) {
      const count = 1 + (n % 24);
      const parts = installmentsOf(n * 7919 + 1, count);
      expect(parts).toHaveLength(count);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(n * 7919 + 1);
      expect(parts[0]! - parts.at(-1)!).toBeLessThan(count);
    }
  });
});

describe("What he has to pay", () => {
  it("CRED-01, CRED-04 the example of the spec: each payment on its date", () => {
    // Given the headphones in 3 instalments, the jacket bought after it closed and the music app in dollars
    const input = { expenses: [buy("auriculares", "2027-01-10", 90_000, 3), buy("campera", "2027-01-27", 60_000)], recurring: [MUSIC], until: "2027-03" };
    // When he looks at what is due. Then the pesos and the dollars are two payments, and each purchase keeps its category
    expect(seen(input)).toEqual([
      ["2027-01-28", 15_000],
      ["2027-02-05", 30_000],
      ["2027-02-28", 15_000],
      ["2027-03-05", 90_000],
      ["2027-03-28", 15_000],
      ["2027-04-05", 30_000],
    ]);
    const march = all(input).find(({ dueOn }) => dueOn === "2027-03-05")!;
    expect(march.lines).toMatchObject([
      { id: "auriculares", number: 2, of: 3, pesosCents: pesos(30_000), categoryId: "ropa" },
      { id: "campera", number: 1, of: 1, pesosCents: pesos(60_000), categoryId: "ropa" },
    ]);
  });

  it("CRED-04 without a day for the dollars, they are due with the pesos", () => {
    const card = { ...AZUL, dates: [{ ...AZUL.dates[0]!, dollarsDay: null }] };
    expect(seen({ cards: [card], expenses: [inDollars("juego", "2027-01-10", 30, 1500)] })).toEqual([["2027-02-05", 45_000]]);
  });

  it("CRED-04, CRED-15 when he says what the dollars cost, it is shared out by the dollars of each one", () => {
    // Given US$ 10 and US$ 30 in the same statement
    const expenses = [inDollars("musica", "2027-01-10", 10, 1500, "musica"), inDollars("juego", "2027-01-11", 30, 1500)];
    // When he pays the 40 together for $62.000
    const [paid] = all({ expenses, marks: [{ cardId: "azul", recurringId: null, month: "2027-01", currency: "USD", paidOn: "2027-01-28", cents: pesos(62_000) }] });
    // Then each one takes its part, and the estimate is still known
    expect(paid).toMatchObject({ paidOn: "2027-01-28", pesosCents: pesos(62_000), estimatedCents: pesos(60_000) });
    expect(paid!.lines.map(({ pesosCents }) => pesosCents / 100)).toEqual([15_500, 46_500]);
  });

  it("CRED-15 whatever they cost, no cent is lost", () => {
    const expenses = [1, 2, 7].map((dollars) => inDollars(`uno-${dollars}`, "2027-01-10", dollars, 1500));
    for (const cents of [1, 1_000_001, 1_555_557]) {
      const [paid] = all({ expenses, marks: [{ cardId: "azul", recurringId: null, month: "2027-01", currency: "USD", paidOn: "2027-01-28", cents }] });
      expect(paid!.lines.reduce((total, { pesosCents }) => total + pesosCents, 0)).toBe(cents);
    }
  });

  it("CRED-06 the taxes and charges he copies are one more line of the pesos", () => {
    const [due] = all({ expenses: [buy("campera", "2027-01-10", 60_000)], charges: [{ cardId: "azul", month: "2027-01", cents: pesos(1_200) }] });
    expect(due).toMatchObject({ pesosCents: pesos(61_200) });
    expect(due!.lines.at(-1)).toMatchObject({ kind: "charges", categoryId: null, pesosCents: pesos(1_200) });
  });

  it("CRED-11 a card without dates has no payments", () => {
    expect(all({ cards: [{ id: "azul", dates: [] }], expenses: [buy("campera", "2027-01-10", 60_000)] })).toEqual([]);
  });

  it("CRED-14 the instalments from before Guita start in the statement he said, whatever their date", () => {
    // Given a fridge with 4 left, loaded in January. When it closes. Then there are 4, from that statement on
    expect(seen({ expenses: [buy("heladera", "2027-01-31", 200_000, 4, { fromMonth: "2027-01" })] })).toEqual([
      ["2027-02-05", 50_000],
      ["2027-03-05", 50_000],
      ["2027-04-05", 50_000],
      ["2027-05-05", 50_000],
    ]);
  });

  it("what is not on a card, has no amount yet or was only a debt is not here", () => {
    const cash = { ...buy("feria", "2027-01-10", 100), payment: { method: "cash" as const, cardId: null, installments: 1 } };
    expect(all({ expenses: [cash, { ...buy("incompleta", "2027-01-10", 0), amount: null, pesosCents: null }] })).toEqual([]);
  });
});

describe("Recurring expenses", () => {
  it("CRED-03 it repeats every month until he stops it, on its day or the last one of the month", () => {
    // Given a rent on the 31st that he stops after March. When he looks ahead. Then there are three
    expect(seen({ recurring: [repeats("alquiler", 300_000, { day: 31, untilMonth: "2027-03" })], until: "2027-06" })).toEqual([
      ["2027-01-31", 300_000],
      ["2027-02-28", 300_000],
      ["2027-03-31", 300_000],
    ]);
  });

  it("CRED-03 a new amount holds from its month on", () => {
    const amounts = [{ from: "2027-01", cents: pesos(300_000) }, { from: "2027-03", cents: pesos(350_000) }];
    expect(seen({ recurring: [repeats("alquiler", 0, { amounts })], until: "2027-03" }).map(([, amount]) => amount)).toEqual([300_000, 300_000, 350_000]);
  });

  it("CRED-17 the amount he corrects when paying is only of that month", () => {
    const marks = [{ cardId: null, recurringId: "luz", month: "2027-01", currency: "ARS" as const, paidOn: "2027-01-09", cents: pesos(46_000) }];
    const [january, february] = all({ recurring: [repeats("luz", 40_000)], marks });
    expect(january).toMatchObject({ paidOn: "2027-01-09", pesosCents: pesos(46_000), lines: [{ pesosCents: pesos(46_000) }] });
    expect(february).toMatchObject({ paidOn: null, pesosCents: pesos(40_000) });
  });

  it("CRED-03 without a day it has no date", () => {
    expect(all({ recurring: [repeats("clases", 20_000, { day: null })], until: "2027-01" })).toMatchObject([{ dueOn: null, pesosCents: pesos(20_000) }]);
  });
});

describe("The day a payment counts", () => {
  const paid = (dueOn: string | null, paidOn: string | null, month = "2027-02") => ({ dueOn, paidOn, month });

  it("CRED-08 the day he paid it, or the due day until then", () => {
    // Given that he is paid on February 5 and it is due on the 3rd
    const months = [{ startedOn: "2027-01-05" }, { startedOn: "2027-02-05" }];
    // When he pays on the 3rd, or a day late but before "Cobré". Then it counts in January
    expect(countsOn(paid("2027-02-03", "2027-02-03"), months)).toBe("2027-02-03");
    expect(countsOn(paid("2027-02-03", "2027-02-04"), months)).toBe("2027-02-04");
    expect(countsOn(paid("2027-02-10", null), months)).toBe("2027-02-10");
  });

  it("CRED-19 what was not paid goes to the new month by itself", () => {
    // Given one that was due on February 3. When "Cobré" comes and it is not marked. Then it counts in the new month
    expect(countsOn(paid("2027-02-03", null), [{ startedOn: "2027-01-05" }])).toBe("2027-02-03");
    expect(countsOn(paid("2027-02-03", null), [{ startedOn: "2027-01-05" }, { startedOn: "2027-02-05" }])).toBe("2027-02-05");
  });

  it.each(["2027-01-17", "2027-01-28", "2027-02-05", "2027-02-13"])("CRED-03 without a date it counts once in the month that starts on %s and is called February", (startedOn) => {
    // Given his month and the next one. When it has no day. Then it falls inside the one with its name
    const day = countsOn(paid(null, null), [{ startedOn }]);
    expect(day >= startedOn && day <= "2027-02-16").toBe(true);
  });
});
