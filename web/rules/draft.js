// What is about to be saved: what the phrase says, or an expense already saved, with his corrections on top (LOAD-02,
// MOV-01). Pure (ADR-0016).

import { installmentsOf, shareOut } from "./credit.js";
import { missingOf, pesosOf } from "./expense.js";
import { readPhrase } from "./phrase.js";

/**
 * @typedef {import("./phrase.js").Payment} Payment
 * @typedef {"ARS" | "USD"} Currency
 * @typedef {{ cents: number, source: "bancor" | "ciudad" | "manual", day: string }} Rate
 *
 * @typedef {object} Share the part that is with somebody, as `Share` in debts.js; somebody new only has a name
 * @property {string} [personId]
 * @property {string} [person]
 * @property {number} cents
 * @property {boolean} settles
 * @property {string | null} debtId
 *
 * @typedef {object} Data what an expense has, as the API gives it and takes it
 * @property {"expense" | "owed"} kind
 * @property {string | null} detail
 * @property {{ cents: number, currency: Currency } | null} amount
 * @property {Rate | null} rate
 * @property {string | null} categoryId
 * @property {string} date
 * @property {Payment} payment
 * @property {number} installments
 * @property {Share[]} [shares]
 * @property {string} [phrase]
 * @property {string} [person] to whom he owes it, if it was not sent yet
 * @property {string | null} [dueOn]
 *
 * @typedef {object} Changes what he corrected by hand
 * @property {number} [cents] always positive: whether it is money given back does not change
 * @property {Currency} [currency]
 * @property {string} [detail]
 * @property {string} [categoryId]
 * @property {string} [date]
 * @property {Payment} [payment]
 * @property {number} [installments]
 * @property {Rate} [rate]
 * @property {Share[]} [shares] of the amount it has with the rest of the corrections
 * @property {string} [person] to whom he owes it
 * @property {string | null} [dueOn]
 *
 * @typedef {"named" | "learned" | "keyword" | null} CategoryFrom
 * @typedef {import("./phrase.js").Debt} Debt
 * @typedef {{ text: string, changes: Changes, expense: Data | null }} Draft
 * @typedef {import("./phrase.js").Context & { dollar: Rate | null }} Context
 */

/**
 * @param {Draft} draft
 * @param {Context} context
 * @returns {Data & { shares: Share[], categoryFrom: CategoryFrom, pesosCents: number | null, missing: import("./expense.js").Missing[], owesNothing: string | null, owed: { person: string, dueOn: string | null } | null }}
 *   `owesNothing` is who gives him back something he does not have in his debts
 *   `owed` is to whom and until when he owes it, if it is not an expense but a debt (DEBT-04)
 */
export function valuesOf({ text, changes, expense }, context) {
  /** @type {Data & { categoryFrom?: CategoryFrom, debt?: Debt | null, dueOn?: string | null }} */
  const base = expense ?? readData(text, changes.currency, context);
  // What was saved without its amount, or what he owes, could not say with whom it was: its phrase does.
  const again = expense?.phrase && (!expense.amount || expense.kind === "owed") ? readPhrase(expense.phrase, context) : null;
  const { debt, dueOn = null } = expense ? { debt: null, ...again, ...(expense.person && { dueOn: expense.dueOn }) } : base;
  const payment = changes.payment ?? base.payment;

  let amount = base.amount && { cents: base.amount.cents, currency: changes.currency ?? base.amount.currency };
  if (changes.cents !== undefined) {
    const sign = (base.amount ? base.amount.cents < 0 : debt && COMES_IN.has(debt.kind)) ? -1 : 1;
    amount = { cents: sign * changes.cents, currency: changes.currency ?? base.amount?.currency ?? "ARS" };
  }

  const person = debt && context.people?.find(({ name }) => name === debt.person);
  const owesNothing = debt?.kind === "returned" && context.people && !person?.owesHim ? debt.person : null;
  const shares = changes.shares ?? sharesOf({ base, amount, debt: owesNothing ? null : debt, context });
  const paysFrom = debt?.kind === "paid" && person?.categoryId;

  const data = {
    kind: base.kind,
    detail: changes.detail ?? base.detail,
    amount,
    rate: amount?.currency === "USD" ? (changes.rate ?? base.rate ?? context.dollar) : null,
    categoryId: changes.categoryId ?? (paysFrom || base.categoryId),
    date: changes.date ?? base.date,
    payment,
    installments: payment.method === "card" ? (changes.installments ?? base.installments) : 1,
    shares,
  };
  const creditor = changes.person ?? expense?.person ?? (debt?.kind === "owed" ? debt.person : null);
  const owed = data.kind === "owed" && context.people && creditor ? { person: creditor, dueOn: changes.dueOn === undefined ? dueOn : changes.dueOn } : null;
  // He pays nothing now: only the amount can be missing.
  const missing = owed ? missingOf(data).filter((one) => one === "amount") : missingOf(data);
  const categoryFrom = (!changes.categoryId && base.categoryFrom) || null;
  return { ...data, categoryFrom, pesosCents: pesosOf(data), missing, owesNothing, owed };
}

const COMES_IN = new Set(["returned", "borrowed"]);
const SETTLES = new Set(["returned", "paid"]);

/** @param {{ base: Data, amount: Data["amount"], debt: Debt | null | undefined, context: Context }} read @returns {Share[]} */
function sharesOf({ base, amount, debt, context }) {
  if (!amount) return [];
  // A loan, or what gives it back, is all with that person (DEBT-01).
  if (debt && debt.kind !== "owed" && context.people) return [{ person: debt.person, cents: amount.cents, settles: SETTLES.has(debt.kind), debtId: null }];
  return base.amount ? withAmount(base.shares ?? [], base.amount.cents, amount.cents) : [];
}

/**
 * The same parts when he corrects the amount: if they were equal they still are, and if all of it was with others, it still is.
 * The rest stay as he said them.
 * @param {Share[]} shares @param {number} from @param {number} to @returns {Share[]}
 */
export function withAmount(shares, from, to) {
  const [first] = shares;
  if (!first || from === to) return shares;
  const own = from - shares.reduce((sum, { cents }) => sum + cents, 0);
  const isSame = (/** @type {number} */ cents) => Math.abs(cents - first.cents) <= shares.length;
  const cents = !own ? shareOut(to, shares.map((share) => share.cents)) : isSame(own) && shares.every((share) => isSame(share.cents)) ? installmentsOf(to, shares.length + 1).slice(1) : null;
  return cents ? shares.map((share, index) => ({ ...share, cents: cents[index] ?? 0 })) : shares;
}

/** What it is, if all of it is with one person: it is not an expense of his. @param {Pick<Data, "amount" | "shares">} data @returns {Debt["kind"] | null} */
export function debtKindOf({ amount, shares = [] }) {
  const [one] = shares;
  if (!amount || !one || shares.length > 1 || one.cents !== amount.cents) return null;
  return amount.cents > 0 ? (one.settles ? "paid" : "lent") : one.settles ? "returned" : "borrowed";
}

/**
 * @param {string} text @param {Currency | undefined} currency @param {Context} context
 * @returns {Data & { categoryFrom: CategoryFrom, debt: Debt | null, dueOn: string | null }}
 */
function readData(text, currency, context) {
  const reading = readPhrase(text, { ...context, currency });
  return {
    kind: reading.missing.includes("debt") ? "owed" : "expense",
    detail: reading.detail || null,
    amount: reading.amount,
    rate: null,
    categoryId: reading.categoryId,
    categoryFrom: reading.categoryFrom,
    date: reading.date,
    payment: reading.payment,
    installments: reading.installments,
    shares: reading.shares.map((share) => ({ ...share, settles: false, debtId: null })),
    debt: reading.debt,
    dueOn: reading.dueOn,
  };
}
