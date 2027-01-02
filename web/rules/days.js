// The totals of each day and of the month (docs/specs/days.md). Pure functions (ADR-0016): nothing of this is stored
// (ADR-0018).

/**
 * @typedef {object} Expense
 * @property {string} date
 * @property {number | null} pesosCents
 * @property {string | null} categoryId
 * @property {{ method: "account" | "cash" | "card" }} payment
 * @property {{ categoryId: string | null, pesosCents: number }[]} [parts] where it counts, if a part is with somebody (EXP-05)
 * @property {string | null} [fromMonth] only in the instalments from before Guita: nothing was spent that day (CRED-14)
 *
 * @typedef {object} Day
 * @property {string} date
 * @property {number} count the ones to complete too (DAY-03)
 * @property {number} accountCount to compare with the history of Mercado Pago (DAY-02)
 * @property {number} outCents what went out that day, without cards
 * @property {number} cardCents what was paid with a card, apart (DAY-01)
 * @property {number} spentCents both, without subtracting what he was given back
 * @property {{ categoryId: string | null, cents: number }[]} categories what makes up `spentCents`, from more to less
 */

/**
 * @param {Expense[]} expenses the ones of the month that count
 * @returns {{ count: number, topDay: string | null, days: Day[] }}
 */
export function daysOf(expenses) {
  const own = expenses.filter(({ fromMonth }) => !fromMonth);
  /** @type {Map<string, Day>} */
  const days = new Map();
  for (const { date, pesosCents, categoryId, payment, parts } of own) {
    const day = days.get(date) ?? { date, count: 0, accountCount: 0, outCents: 0, cardCents: 0, spentCents: 0, categories: [] };
    days.set(date, day);
    const cents = pesosCents ?? 0;
    day.count++;
    if (payment.method === "account") day.accountCount++;
    if (payment.method === "card") day.cardCents += cents;
    else day.outCents += cents;
    if (cents <= 0) continue;
    day.spentCents += cents;
    for (const part of parts ?? [{ categoryId, pesosCents: cents }]) {
      const category = day.categories.find((one) => one.categoryId === part.categoryId);
      if (category) category.cents += part.pesosCents;
      else day.categories.push({ categoryId: part.categoryId, cents: part.pesosCents });
    }
  }
  const sorted = [...days.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const day of sorted) day.categories.sort((a, b) => b.cents - a.cents);
  const top = sorted.reduce((/** @type {Day | null} */ best, day) => (day.spentCents > (best?.spentCents ?? 0) ? day : best), null);
  return { count: own.length, topDay: top?.date ?? null, days: sorted };
}
