// "¿Lo compro?": whether something he wants to buy is a good idea, and why (docs/specs/buy.md). Fixed rules, without AI, and
// pure functions (ADR-0016). Amounts are integer cents of a peso.

import { comingMonths, countedIn, paymentsIn, paymentsOf, warningsOf } from "./credit.js";
import { groupPaceOf, leftToShare, nameMonth } from "./month.js";

/**
 * @typedef {import("./credit.js").Payment} Payment
 * @typedef {import("./month.js").Group} Group
 * @typedef {import("./month.js").Line} Line
 * @typedef {import("./credit.js").Purchase} Asked what he wants to buy, as if he had already bought it today
 *
 * @typedef {object} Situation how he is
 * @property {string} today
 * @property {{ id: string, dates: import("./credit.js").CardDates[] }[]} cards
 * @property {import("./month.js").Category[]} categories
 * @property {Payment[]} payments
 * @property {Parameters<typeof warningsOf>[1]["rules"]} rules
 * @property {{ startedOn: string }[]} months the ones he started
 * @property {string} to the last day of the open one
 * @property {{ startedOn: string, salaryCents: number, incomes: { cents: number }[], savingsCents: number, lines: Group[] } | null} budget the open one
 *
 * @typedef {object} MonthOf a month in which he would pay
 * @property {string} name YYYY-MM
 * @property {boolean} isSupposed he has not built it yet: it has the budget of the open one
 * @property {string} categoryId the one that is compared: the sub-category or, if it has no estimate, its category
 * @property {number | null} budgetCents null if he estimated nothing
 * @property {number} takenCents what he already spent or has to pay there
 * @property {number} freeCents
 * @property {number} cents what he would pay for it
 *
 * @typedef {{ why: "short", categoryId: string, months: MonthOf[] } | { why: "fast", categoryId: string } | { why: "savings", cents: number }} OfMonth
 * @typedef {OfMonth | ({ why: "large", pesosCents: number } | { why: "limit", months: { month: string, pesosCents: number }[] })} Reason
 */

/** @param {Group[]} lines @param {string | null} id the sub-category with its estimate or, without one, the whole category */
function lineFor(lines, id) {
  const group = lines.find((one) => one.categoryId === id || one.inside.some(({ categoryId }) => categoryId === id));
  const inside = group?.inside.find(({ categoryId, adjusted }) => categoryId === id && adjusted !== null);
  return { line: inside ?? group ?? null, ids: new Set(inside || !group ? [id] : [group.categoryId, ...group.inside.map(({ categoryId }) => categoryId)]) };
}

/** What counts in those categories of some payments. @param {Payment[]} payments @param {Set<string | null>} ids */
const takenBy = (payments, ids) =>
  countedIn(payments, { from: "", to: "9999", months: [], chargesId: null })
    .filter(({ categoryId }) => ids.has(categoryId))
    .reduce((sum, { pesosCents }) => sum + pesosCents, 0);

/**
 * The answer, always with its reasons (BUY-01): "no" if it does not fit or breaks a rule, "think" if it fits but he is going
 * fast or it would come out of his savings, and "yes" if none of that.
 * @param {Asked} asked @param {Situation} now
 * @returns {{ answer: "no" | "think" | "yes", reasons: Reason[], months: MonthOf[] }}
 */
export function answerTo(asked, now) {
  const months = monthsOf(asked, now);
  const dates = now.cards.find(({ id }) => id === asked.payment.cardId)?.dates ?? [];
  const short = months.filter(({ cents, freeCents }) => cents > freeCents);
  /** @type {Reason[]} */
  const against = warningsOf(asked, { rules: now.rules, payments: now.payments, dates }).map(({ rule, ...rest }) => /** @type {Reason} */ ({ why: rule, ...rest }));
  if (short[0]) against.unshift({ why: "short", categoryId: short[0].categoryId, months: short });
  if (against.length) return { answer: "no", reasons: against, months };
  const doubts = doubtsOf(asked, now, months);
  return { answer: doubts.length ? "think" : "yes", reasons: doubts, months };
}

/** Every month in which he would pay, next to what he has there (BUY-02). @param {Asked} asked @param {Situation} now @returns {MonthOf[]} */
function monthsOf(asked, { budget, cards, payments, months, to, today }) {
  if (!budget) return []; // BUY-05
  const { line, ids } = lineFor(budget.lines, asked.categoryId);
  const categoryId = line?.categoryId ?? asked.categoryId ?? "";
  const budgetCents = line?.adjusted ?? null;
  const month = (/** @type {string} */ startsOn, /** @type {boolean} */ isSupposed, /** @type {number} */ takenCents, /** @type {number} */ cents) => ({
    ...{ name: nameMonth(startsOn), isSupposed, categoryId, budgetCents, takenCents, cents },
    freeCents: Math.max(0, (budgetCents ?? 0) - takenCents),
  });
  const taken = (line?.spent ?? 0) + (line?.committed ?? 0);
  if (asked.payment.method !== "card") return [month(budget.startedOn, false, taken, asked.pesosCents ?? 0)];

  const own = paymentsOf({ cards: cards.filter(({ id }) => id === asked.payment.cardId), expenses: [asked], recurring: [], charges: [], marks: [], until: "", rate: null });
  const sum = (/** @type {Payment[]} */ list) => list.reduce((total, { pesosCents }) => total + pesosCents, 0);
  const span = { startedOn: budget.startedOn, months, today, count: asked.installments + 2 };
  const before = comingMonths(payments, span);
  return [
    month(budget.startedOn, false, taken, sum(paymentsIn(own, { from: budget.startedOn, to, months }))),
    ...comingMonths(own, span).map(({ startsOn, payments: its }, index) => month(startsOn, true, takenBy(before[index]?.payments ?? [], ids), sum(its))),
  ].filter(({ cents }) => cents > 0);
}

/** It is enough, but. @param {Asked} asked @param {Situation} now @param {MonthOf[]} months @returns {OfMonth[]} */
function doubtsOf(asked, { budget, today, categories }, months) {
  const current = months.find(({ isSupposed }) => !isSupposed);
  if (!budget || !current) return [];
  const { line } = lineFor(budget.lines, asked.categoryId);
  /** @type {OfMonth[]} */
  const doubts = [];
  if (line && asked.payment.method !== "card") {
    const after = { ...line, spent: line.spent + current.cents, inside: [] };
    if (groupPaceOf(after, { startedOn: budget.startedOn, today, categories }).fast) doubts.push({ why: "fast", categoryId: current.categoryId });
  }
  // What he went over in other categories has to come from somewhere (GOAL-01).
  const over = budget.lines.reduce((sum, one) => sum + Math.max(0, one.spent + one.committed - (one.adjusted ?? 0)), 0);
  const missing = Math.min(budget.savingsCents, over - leftToShare(budget, budget.lines));
  if (missing > 0) doubts.push({ why: "savings", cents: missing });
  return doubts;
}
