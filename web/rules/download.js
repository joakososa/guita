// When to remind him to download his data, until the automatic backup exists (DWN-03).

const DAY = 24 * 60 * 60 * 1000;
const REMIND_AFTER_DAYS = 7;

/**
 * How many whole days he has been without a copy, if they are more than a week; if not, null.
 * @param {string | null} last the last full download
 * @param {string | undefined} start when he began to use the app: what counts if he never downloaded
 * @param {number} now
 */
export function daysWithoutCopy(last, start, now) {
  const from = last ?? start;
  if (!from) return null;
  const passed = now - Date.parse(from);
  return passed > REMIND_AFTER_DAYS * DAY ? Math.floor(passed / DAY) : null;
}
