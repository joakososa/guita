// What the app learned: how a text is compared and how its category is found (ADR-0021). Pure functions: no network,
// no clock, no storage (ADR-0016).

/**
 * What was learned, already without the ambiguous words. Keys are normalised texts; values are category ids.
 * @typedef {{ phrases: Record<string, string>, words: Record<string, string> }} Learned
 */

/** Words that say nothing alone, so they are not learned nor looked up. */
const LINKING = new Set(
  "con del des los las les una uno unos unas por para que sin sobre entre hasta desde muy mas esto eso esta este".split(" "),
);

const MAX_WORDS = 8;

/** Lower case, without accents (the ñ stays), punctuation or repeated spaces. @param {string} text */
export function normalize(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/(?<!n)[\u0300-\u036f]|(?<=n)[\u0300-\u0302\u0304-\u036f]/g, "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The loose words of a detail worth learning. @param {string} detail */
export function wordsOf(detail) {
  const words = normalize(detail)
    .split(" ")
    .filter((word) => word.length > 2 && !/^\d/.test(word) && !LINKING.has(word));
  return [...new Set(words)].slice(0, MAX_WORDS);
}

/**
 * The category learned for a whole detail.
 * @param {string} detail
 * @param {Learned} learned
 * @param {(categoryId: string) => boolean} isActive categories he archived are not proposed
 * @returns {string | null}
 */
export function findPhrase(detail, learned, isActive) {
  const id = lookUp(learned.phrases, normalize(detail));
  return id && isActive(id) ? id : null;
}

/**
 * The category learned for its loose words, if they all agree.
 * @param {string} detail
 * @param {Learned} learned
 * @param {(categoryId: string) => boolean} isActive categories he archived are not proposed
 * @returns {string | null}
 */
export function findWords(detail, learned, isActive) {
  const found = new Set(wordsOf(detail).map((word) => lookUp(learned.words, word)).filter((id) => id && isActive(id)));
  const [first] = found;
  return found.size === 1 && first ? first : null;
}

/** @param {Record<string, string>} table @param {string} key */
const lookUp = (table, key) => (Object.hasOwn(table, key) ? (table[key] ?? null) : null);
