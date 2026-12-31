// How money and days are written on the screen. The text is in Spanish (ADR-0010).

const TIME_ZONE = "America/Argentina/Buenos_Aires";
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** 1400000 cents are "$14.000"; the cents show only if there are some. @param {number} cents @param {"ARS" | "USD"} [currency] */
export function money(cents, currency = "ARS") {
  return `${cents < 0 ? "−" : ""}${currency === "USD" ? "US$ " : "$"}${figures(Math.abs(cents))}`;
}

/** The figure alone, as it goes in a field to edit. @param {number} cents */
export function figures(cents) {
  const digits = cents % 100 ? 2 : 0;
  return (cents / 100).toLocaleString("es-AR", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: true });
}

/** Today in Argentina, YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });

/** "hoy", "ayer" or "lun 11/1". @param {string} day @param {string} now */
export function dayName(day, now) {
  const date = new Date(`${day}T00:00:00Z`);
  const ago = Math.round((new Date(`${now}T00:00:00Z`).getTime() - date.getTime()) / 86_400_000);
  if (ago === 0) return "hoy";
  if (ago === 1) return "ayer";
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`;
}

const MONTHS = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
/** "enero". @param {string} month YYYY-MM */
export const monthName = (month) => MONTHS[Number(month.slice(5, 7)) - 1] ?? "";

/** "10/1". @param {string} day */
export const shortDay = (day) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;

/** The calendar months from one day to another, both included. @param {string} from @param {string} to */
export function monthsBetween(from, to) {
  const months = [];
  for (const day = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); day.toISOString().slice(0, 7) <= to.slice(0, 7); day.setUTCMonth(day.getUTCMonth() + 1)) {
    months.push(day.toISOString().slice(0, 7));
  }
  return months;
}

/** That month and the ones before it, from newest to oldest. @param {string} month YYYY-MM @param {number} count */
export function monthsUntil(month, count) {
  const last = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  return Array.from({ length: count }, (_, i) => `${Math.floor((last - i) / 12)}-${String(((last - i) % 12) + 1).padStart(2, "0")}`);
}

/** Every day of a month. @param {string} month YYYY-MM */
export function daysIn(month) {
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

/** @param {string} text */
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
