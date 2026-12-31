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

/** @param {string} text */
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
