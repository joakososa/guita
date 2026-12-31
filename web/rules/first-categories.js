// The categories proposed the first time (CAT-01), and the colours to choose from. Generic on purpose: his real list is
// only in the app. They are the ones of common-words.js, so that a taxi goes to Transporte from the first day.

/** Told apart by lightness too, not only by hue. */
export const PALETTE = [
  "#2f6fde", "#23803a", "#f08a24", "#d6409f", "#e0b100", "#0f8b9c", "#5aa9e6", "#7a5af0",
  "#8d6e4f", "#00806a", "#b08be8", "#4a63a8", "#f07fa5", "#38c4c0", "#7d8288", "#bdbcb3",
];

const NAMES = ["Súper", "Feria", "Comida pedida", "Salidas", "Regalos", "Salud", "Transporte", "Suscripciones", "Casa", "Ropa"];

/** @type {{ name: string, color: string }[]} */
export const FIRST_CATEGORIES = NAMES.map((name, i) => ({ name, color: /** @type {string} */ (PALETTE[i]) }));

/** The first colour that nobody has yet. @param {string[]} used */
export const freeColor = (used) => PALETTE.find((color) => !used.includes(color)) ?? /** @type {string} */ (PALETTE[0]);
