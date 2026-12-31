// What an expense is worth in pesos and what it is still missing. Pure functions shared by the phone and the server
// (ADR-0016). Every rounding of money is done here (ADR-0017).

/**
 * @typedef {object} Expense the part of an expense these rules look at
 * @property {"expense" | "owed"} kind
 * @property {string | null} detail
 * @property {{ cents: number, currency: "ARS" | "USD" } | null} amount
 * @property {{ cents: number } | null} rate cents of a peso per dollar
 * @property {string | null} categoryId
 * @property {{ method: "account" | "cash" | "card", cardId?: string | null }} payment
 *
 * @typedef {"amount" | "detail" | "category" | "card" | "rate" | "debt"} Missing
 */

/** What it adds in pesos, in cents; null if it cannot be known yet (USD-01). @param {Pick<Expense, "amount" | "rate">} expense */
export function pesosOf({ amount, rate }) {
  if (!amount) return null;
  if (amount.currency === "ARS") return amount.cents;
  if (!rate) return null;
  // Rounded without its sign, so that what is given back is worth the same as what was lent.
  return Math.sign(amount.cents) * Math.round((Math.abs(amount.cents) * rate.cents) / 100);
}

/** What he still has to say; empty when it is complete (LOAD-04, PHR-12). @param {Expense} expense @returns {Missing[]} */
export function missingOf(expense) {
  /** @type {Missing[]} */
  const missing = [];
  if (!expense.amount) missing.push("amount");
  if (!expense.detail) missing.push("detail");
  if (!expense.categoryId) missing.push("category");
  if (expense.payment.method === "card" && !expense.payment.cardId) missing.push("card");
  if (expense.amount && pesosOf(expense) === null) missing.push("rate");
  if (expense.kind === "owed") missing.push("debt");
  return missing;
}
