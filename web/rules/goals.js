// How much he saved for a goal and how long it takes to reach it (docs/specs/goals.md). Pure functions (ADR-0016): none of
// this is stored (ADR-0018). Integer cents of the currency of the goal (GOAL-03).

/**
 * @typedef {object} Progress
 * @property {number} savedCents
 * @property {number} leftCents what he needs to reach it
 * @property {number} averageCents what he sets aside a month, since the first time he did
 * @property {number | null} monthsLeft at that pace; null if he has not set anything aside yet
 */

/**
 * @param {{ targetCents: number, initialCents: number }} goal `initialCents` is what he already had (GOAL-04)
 * @param {object} moved
 * @param {number[]} moved.monthly what he set aside in each of his months, from oldest to newest; 0 if nothing
 * @param {number[]} moved.used what he bought with it (GOAL-02)
 * @returns {Progress}
 */
export function progressOf({ targetCents, initialCents }, { monthly, used }) {
  const sum = (/** @type {number[]} */ list) => list.reduce((total, cents) => total + cents, 0);
  const since = monthly.findIndex((cents) => cents > 0);
  const months = since < 0 ? [] : monthly.slice(since);
  const averageCents = months.length ? Math.round(sum(months) / months.length) : 0;
  const savedCents = initialCents + sum(monthly) - sum(used);
  const leftCents = Math.max(0, targetCents - savedCents);
  return { savedCents, leftCents, averageCents, monthsLeft: !leftCents ? 0 : averageCents ? Math.ceil(leftCents / averageCents) : null };
}
