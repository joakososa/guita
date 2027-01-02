// How much he saved for each goal and how long it takes (docs/specs/goals.md, ADR-0016). Given-When-Then. Every goal and
// amount is invented.

import { describe, expect, it } from "vitest";
import { progressOf } from "../web/rules/goals.js";

const pesos = (amount: number) => amount * 100;
const trip = { targetCents: pesos(1_200_000), initialCents: pesos(300_000) };
/** What he set aside in each month, from oldest to newest. */
const saving = (...amounts: number[]) => amounts.map(pesos);

describe("Savings goals", () => {
  it.each([
    [[], 300_000, 900_000],
    [[100_000], 400_000, 800_000],
    [[100_000, 100_000], 500_000, 700_000],
    [[100_000, 100_000, 100_000], 600_000, 600_000],
  ])("GOAL-01, GOAL-04 with %j set aside on top of the $300.000 he had, he saved $%i", (amounts, saved, left) => {
    // Given the goal of the spec, "Viaje"
    // When some months go by
    // Then it goes up with each one
    expect(progressOf(trip, { monthly: saving(...amounts), used: [] })).toMatchObject({ savedCents: pesos(saved), leftCents: pesos(left) });
  });

  it("GOAL-05 at $100.000 a month, $600.000 take 6 months", () => {
    // Given three months
    // When he looks at the goal
    // Then it says how long it takes at his average
    expect(progressOf(trip, { monthly: saving(100_000, 100_000, 100_000), used: [] })).toMatchObject({ averageCents: pesos(100_000), monthsLeft: 6 });
    // And a month without setting anything aside lowers the average: $200.000 in 3 months
    expect(progressOf(trip, { monthly: saving(100_000, 0, 100_000), used: [] })).toMatchObject({ averageCents: 6_666_667, monthsLeft: 11 });
  });

  it("GOAL-05 the months before he started setting money aside do not count", () => {
    // Given two months before the goal had anything
    // When he sets aside $100.000
    // Then his average is that, and not a third of it
    expect(progressOf(trip, { monthly: saving(0, 0, 100_000), used: [] })).toMatchObject({ averageCents: pesos(100_000), monthsLeft: 8 });
  });

  it("GOAL-05 without having set anything aside there is no answer, and once he reaches it nothing is left", () => {
    // Given a goal without any month, and one that is complete
    // When he looks at them
    // Then it does not invent a number
    expect(progressOf(trip, { monthly: [], used: [] })).toMatchObject({ averageCents: 0, monthsLeft: null });
    expect(progressOf(trip, { monthly: saving(950_000), used: [] })).toMatchObject({ savedCents: pesos(1_250_000), leftCents: 0, monthsLeft: 0 });
  });

  it("GOAL-02 what he buys with it lowers what he saved, and not his average", () => {
    // Given $500.000 saved
    // When he buys the ticket, $300.000
    // Then $200.000 are left
    expect(progressOf(trip, { monthly: saving(100_000, 100_000), used: [pesos(300_000)] })).toEqual({
      ...{ savedCents: pesos(200_000), leftCents: pesos(1_000_000), averageCents: pesos(100_000), monthsLeft: 10 },
    });
  });
});
