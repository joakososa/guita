// What is about to be saved: what the phrase says, or an expense already saved, with his corrections on top (LOAD-02,
// MOV-01). Pure (ADR-0016).

import { missingOf, pesosOf } from "./expense.js";
import { readPhrase } from "./phrase.js";

/**
 * @typedef {import("./phrase.js").Payment} Payment
 * @typedef {"ARS" | "USD"} Currency
 * @typedef {{ cents: number, source: "bancor" | "ciudad" | "manual", day: string }} Rate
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
 *
 * @typedef {"named" | "learned" | "keyword" | "common" | null} CategoryFrom
 * @typedef {{ text: string, changes: Changes, expense: Data | null }} Draft
 * @typedef {import("./phrase.js").Context & { dollar: Rate | null }} Context
 */

/**
 * @param {Draft} draft
 * @param {Context} context
 * @returns {Data & { categoryFrom: CategoryFrom, pesosCents: number | null, missing: import("./expense.js").Missing[] }}
 */
export function valuesOf({ text, changes, expense }, context) {
  /** @type {Data & { categoryFrom?: CategoryFrom }} */
  const base = expense ?? readData(text, changes.currency, context);
  const payment = changes.payment ?? base.payment;

  let amount = base.amount && { cents: base.amount.cents, currency: changes.currency ?? base.amount.currency };
  if (changes.cents !== undefined) {
    const sign = base.amount && base.amount.cents < 0 ? -1 : 1;
    amount = { cents: sign * changes.cents, currency: changes.currency ?? base.amount?.currency ?? "ARS" };
  }

  /** @type {Data} */
  const data = {
    // If he gives what he "owes" another category, it is an expense like any other.
    kind: changes.categoryId ? "expense" : base.kind,
    detail: changes.detail ?? base.detail,
    amount,
    rate: amount?.currency === "USD" ? (changes.rate ?? base.rate ?? context.dollar) : null,
    categoryId: changes.categoryId ?? base.categoryId,
    date: changes.date ?? base.date,
    payment,
    installments: payment.method === "card" ? (changes.installments ?? base.installments) : 1,
  };
  const categoryFrom = (!changes.categoryId && base.categoryFrom) || null;
  return { ...data, categoryFrom, pesosCents: pesosOf(data), missing: missingOf(data) };
}

/**
 * @param {string} text @param {Currency | undefined} currency @param {Context} context
 * @returns {Data & { categoryFrom: CategoryFrom }}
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
  };
}
