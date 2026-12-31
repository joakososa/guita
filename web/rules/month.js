// The month and its budget (docs/specs/budget.md, docs/specs/views.md). Pure functions (ADR-0016): nothing of this is
// stored (ADR-0018). Amounts are cents of a peso.

import { tree } from "./categories.js";

const DAY = 24 * 60 * 60 * 1000;
/** How much above the pace is fast (BUD-15). */
const MARGIN = 1.1;

/**
 * @typedef {{ id: string, name: string, parentId?: string | null, role?: string | null, archivedAt?: string | null, paced?: boolean }} Category
 * @typedef {{ categoryId: string | null, pesosCents: number | null, payment: { method: "account" | "cash" | "card" } }} Expense
 *
 * @typedef {object} Estimate one he put, oldest first; an adjustment is another one (BUD-04)
 * @property {string} categoryId
 * @property {number} cents
 * @property {boolean} planned it was there when the month started: the original plan
 * @property {boolean} ongoing "from now on"
 * @property {string | null} reason
 *
 * @typedef {object} Line
 * @property {string | null} categoryId null for what has no category yet
 * @property {boolean} undetailed what goes straight to a category that has sub-categories (BUD-12)
 * @property {number | null} original null if he had not estimated it
 * @property {number | null} adjusted the plan as it is now
 * @property {number | null} ongoing the last one "from now on", for the next month
 * @property {string | null} reason of the last adjustment
 * @property {number} spent what went out, with the cards and the recurring expenses he already paid
 * @property {number} committed of the cards and the recurring expenses, what he has not paid yet (BUD-22)
 * @property {number} fixed the part of `spent` that was paid like that: it says nothing about his pace
 * @property {number | null} available
 *
 * @typedef {Line & { inside: Line[] }} Group
 *
 * @typedef {object} Money what comes in and what is set apart
 * @property {number} salaryCents
 * @property {{ cents: number }[]} incomes the others of that month (BUD-18)
 * @property {number | null} cardsCents an amount apart, until the app calculates them; null if they are inside the estimates (BUD-20)
 * @property {number} savingsCents
 */

const dayNumber = (/** @type {string} */ day) => Date.parse(`${day}T00:00:00Z`) / DAY;
const dayOf = (/** @type {number} */ number) => new Date(number * DAY).toISOString().slice(0, 10);

/** The same day of the next month, or its last day if that month is shorter. @param {string} day */
function monthLater(day) {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date, last)) / DAY;
}

/**
 * The days of the month a day falls in: from one payday to the day before the next (BUD-07, BUD-08), or the calendar month
 * before the first one (BUD-09).
 * @param {string} day
 * @param {{ startedOn: string }[]} months
 * @returns {{ from: string, to: string | null }} without an end while it is open
 */
export function periodOf(day, months) {
  const starts = months.map(({ startedOn }) => startedOn).sort();
  const from = starts.findLast((start) => start <= day);
  const next = starts.find((start) => start > day);
  const before = next ? dayOf(dayNumber(next) - 1) : null;
  if (from) return { from, to: before };
  const first = `${day.slice(0, 7)}-01`;
  const last = dayOf(monthLater(first) - 1);
  return { from: first, to: before && before < last ? before : last };
}

/**
 * The months he can choose, from newest to oldest: his, and before the first one the calendar ones (VIEW-08, BUD-09).
 * @param {string} today @param {{ startedOn: string }[]} months @param {number} count
 */
export function periodsUntil(today, months, count) {
  const periods = [];
  for (let day = today; periods.length < count; day = dayOf(dayNumber(periods.at(-1)?.from ?? day) - 1)) {
    const period = periodOf(day, months);
    periods.push({ ...period, isHis: months.some(({ startedOn }) => startedOn === period.from) });
  }
  return periods;
}

/**
 * What he planned, spent and has left in each category and sub-category (BUD-05, BUD-11, BUD-12).
 * @param {object} month
 * @param {Category[]} month.categories
 * @param {Estimate[]} month.estimates
 * @param {Expense[]} month.expenses
 * @param {{ categoryId: string | null, pesosCents: number, paid: boolean }[]} [month.payments] what it counts of the cards
 *   and the recurring expenses (BUD-20)
 * @returns {Group[]} in the order of the categories
 */
export function linesOf({ categories, estimates, expenses, payments = [] }) {
  const [fixed, committed] = [true, false].map((which) => {
    /** @type {Map<string | null, number>} */
    const cents = new Map();
    for (const { categoryId, pesosCents, paid } of payments) if (paid === which) cents.set(categoryId, (cents.get(categoryId) ?? 0) + pesosCents);
    return cents;
  });
  /** @type {Map<string | null, number>} */
  const spent = new Map(fixed);
  for (const { categoryId, pesosCents, payment } of expenses) {
    if (payment.method === "card") continue; // it counts when it is paid (BUD-17)
    spent.set(categoryId, (spent.get(categoryId) ?? 0) + (pesosCents ?? 0));
  }

  /** @returns {Line} @param {string | null} categoryId */
  const lineOf = (categoryId, undetailed = false) => {
    const own = estimates.filter((one) => one.categoryId === categoryId);
    const adjusted = own.at(-1)?.cents ?? null;
    const gone = spent.get(categoryId) ?? 0;
    const toPay = committed?.get(categoryId) ?? 0;
    return {
      categoryId,
      undetailed,
      original: own.findLast(({ planned }) => planned)?.cents ?? null,
      adjusted,
      ongoing: own.findLast(({ ongoing }) => ongoing)?.cents ?? null,
      reason: own.at(-1)?.reason ?? null,
      spent: gone,
      committed: toPay,
      fixed: fixed?.get(categoryId) ?? 0,
      available: adjusted === null ? null : adjusted - gone - toPay,
    };
  };
  const used = (/** @type {string} */ id) => spent.has(id) || committed?.has(id) || estimates.some(({ categoryId }) => categoryId === id);

  const seen = categories.filter(({ id, archivedAt }) => !archivedAt || used(id) || categories.some((one) => one.parentId === id && used(one.id)));

  const groups = tree(seen).map(({ category, inside }) => {
    const own = lineOf(category.id, inside.length > 0);
    if (!inside.length) return { ...own, inside: [] };
    const all = inside.map(({ id }) => lineOf(id));
    if (used(category.id)) all.push(own);
    const adjusted = sum(all, "adjusted");
    const [gone, toPay, already] = [total(all, "spent"), total(all, "committed"), total(all, "fixed")];
    return {
      ...{ categoryId: category.id, undetailed: false, original: sum(all, "original"), adjusted, ongoing: null, reason: null },
      ...{ spent: gone, committed: toPay, fixed: already, available: adjusted === null ? null : adjusted - gone - toPay, inside: all },
    };
  });
  return spent.has(null) || committed?.has(null) ? [...groups, { ...lineOf(null), inside: [] }] : groups;
}

/**
 * The same groups with some more expenses: what the phone has not sent yet (BUD-06).
 * @param {Group[]} groups @param {Expense[]} expenses @param {Category[]} categories @returns {Group[]}
 */
export function plusExpenses(groups, expenses, categories) {
  const extra = linesOf({ categories, estimates: [], expenses });
  /** @template {Line} T @param {T} line @param {number} cents @returns {T} */
  const plus = (line, cents) => ({ ...line, spent: line.spent + cents, available: line.available === null ? null : line.available - cents });
  /** @template {Line} T @param {T[]} lines @param {T[]} more @param {(line: T, one: T) => T} [and] @returns {T[]} */
  const merge = (lines, more, and = (line) => line) => [
    ...lines.map((line) => {
      const one = more.find(({ categoryId }) => categoryId === line.categoryId);
      return one ? and(plus(line, one.spent), one) : line;
    }),
    ...more.filter(({ categoryId, spent }) => spent && !lines.some((line) => line.categoryId === categoryId)),
  ];
  return merge(groups, extra, (group, one) => ({ ...group, inside: merge(group.inside, one.inside) }));
}

/** Null if none has it. @param {Line[]} lines @param {"original" | "adjusted"} of */
function sum(lines, of) {
  const known = lines.map((one) => one[of]).filter((cents) => cents !== null);
  return known.length ? known.reduce((total, cents) => total + cents, 0) : null;
}

/** @param {Line[]} lines @param {"spent" | "committed" | "fixed"} of */
const total = (lines, of) => lines.reduce((all, one) => all + (one[of] ?? 0), 0);

/** The ones that have their own estimate: sub-categories, and categories without them. @param {Group[]} groups @returns {Line[]} */
const single = (groups) => groups.flatMap((group) => (group.inside.length ? group.inside : [group]));

/**
 * What to put in the next month, from this line of the previous one (BUD-04, BUD-10), or what is already committed if it is
 * more (BUD-21).
 * @param {Pick<Line, "ongoing" | "spent" | "adjusted">} previous @param {number} [committed] in the next month
 */
export function suggestionOf({ ongoing, spent, adjusted }, committed = 0) {
  const usual = ongoing ?? (spent > 0 ? spent : adjusted);
  return committed > (usual ?? 0) ? committed : usual;
}

/** @param {Money} money */
const comesIn = ({ salaryCents, incomes }) => incomes.reduce((total, { cents }) => total + cents, salaryCents);

/** What he has not given a use yet; below zero, the month cannot start (BUD-03). @param {Money} money @param {Group[]} groups */
export function leftToShare(money, groups) {
  return comesIn(money) - (money.cardsCents ?? 0) - money.savingsCents - groups.reduce((total, { adjusted }) => total + (adjusted ?? 0), 0);
}

/** The money that was left when the month ended (BUD-19). @param {Money} money @param {Group[]} groups */
export function leftOver(money, groups) {
  return comesIn(money) - (money.cardsCents ?? 0) - money.savingsCents - groups.reduce((total, { spent }) => total + spent, 0);
}

/**
 * How much he should have spent by today, and whether he is going fast (BUD-15). Today counts as a whole day.
 * @param {{ cents: number | null, spent: number, startedOn: string, today: string, paced?: boolean }} line `paced` is
 *   false in what is paid all at once (BUD-16)
 * @returns {{ expected: number | null, fast: boolean }}
 */
export function paceOf({ cents, spent, startedOn, today, paced = true }) {
  if (cents === null || !paced) return { expected: null, fast: false };
  const start = dayNumber(startedOn);
  const part = (dayNumber(today) - start + 1) / (monthLater(startedOn) - start);
  const expected = Math.round(cents * Math.min(1, Math.max(0, part)));
  return { expected, fast: spent > Math.round(expected * MARGIN) };
}

/**
 * The pace of a category: the one of what it has inside (VIEW-04). What is paid all at once counts as what was spent, so
 * that it moves the line and never makes it look fast nor slow (BUD-16). The same with what goes on a card or repeats: only
 * the rest of the estimate is compared with what he spends day by day (BUD-22).
 * @param {Group} group @param {{ startedOn: string, today: string, categories: Category[] }} month
 */
export function groupPaceOf(group, { startedOn, today, categories }) {
  const unpaced = new Set(categories.filter(({ paced }) => paced === false).map(({ id }) => id));
  let expected = 0;
  let still = 0;
  let paced = 0;
  let isPaced = false;
  for (const line of single([group])) {
    const isStill = unpaced.has(line.categoryId ?? "");
    const { spent, committed = 0, fixed = 0 } = line;
    const rest = line.adjusted === null ? null : Math.max(0, line.adjusted - committed - fixed);
    const pace = paceOf({ cents: rest, spent: spent - fixed, startedOn, today, paced: !isStill });
    still += isStill ? spent + committed : fixed + committed;
    if (!isStill) paced += spent - fixed;
    if (pace.expected !== null) isPaced = true;
    expected += pace.expected ?? 0;
  }
  return isPaced ? { expected: expected + still, fast: paced > Math.round(expected * MARGIN) } : { expected: null, fast: false };
}

/** The month its name comes from: where most of its days are. @param {string} startedOn @returns {string} YYYY-MM */
export const nameMonth = (startedOn) => dayOf(dayNumber(startedOn) + 15).slice(0, 7);

/** Today included, until a month after he was paid; 0 if it already passed. @param {string} startedOn @param {string} today */
export const daysLeft = (startedOn, today) => Math.max(0, monthLater(startedOn) - dayNumber(today));

/** The last day before he is likely to be paid again, or today if that passed. @param {string} startedOn @param {string} today */
export const lastDay = (startedOn, today) => dayOf(Math.max(monthLater(startedOn) - 1, dayNumber(today)));

/** What did not go as planned (VIEW-02), the largest first. @param {Group[]} groups */
export function deviationsOf(groups) {
  const lines = single(groups);
  return {
    over: lines.filter(({ available }) => (available ?? 0) < 0).sort((a, b) => (a.available ?? 0) - (b.available ?? 0)),
    unplanned: lines.filter(({ adjusted, spent }) => adjusted === null && spent > 0).sort((a, b) => b.spent - a.spent),
    adjusted: lines.filter(({ original, adjusted }) => adjusted !== original),
  };
}

/**
 * Where he spends the most, compared with the previous month (VIEW-06). Debts do not count.
 * @param {Group[]} groups @param {Group[]} previous @param {Category[]} categories
 */
export function biggest(groups, previous, categories) {
  const debts = new Set(categories.filter(({ role }) => role === "debt").map(({ id }) => id));
  const all = previous.flatMap((group) => [group, ...group.inside]);
  const before = (/** @type {Line} */ line) =>
    all.find(({ categoryId, undetailed }) => categoryId === line.categoryId && undetailed === line.undetailed)?.spent ?? 0;
  /** @template {Line} T @param {T[]} lines */
  const sorted = (lines) =>
    lines.filter(({ spent }) => spent > 0).map((line) => ({ ...line, before: before(line) })).sort((a, b) => b.spent - a.spent);
  return sorted(groups.filter(({ categoryId }) => !debts.has(categoryId ?? ""))).map((group) => ({ ...group, inside: sorted(group.inside) }));
}
