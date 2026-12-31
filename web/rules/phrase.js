// Reads a phrase such as "14 mil, pollo con papas, amigos" and splits it into the data of an expense
// (docs/specs/phrase.md). Fixed rules, no AI. Pure: today, the categories, the cards and what was learned come as
// arguments (ADR-0016), so the phone and the server give the same answer.

import { COMMON_WORDS } from "./common-words.js";
import { findPhrase, findWords, normalize } from "./learned.js";

/**
 * @typedef {{ id: string, name: string, role?: "debt" | "card_charges", parentId?: string | null, keywords?: string[] }} Category
 * @typedef {{ id: string, name: string }} Card
 * @typedef {{ method: "account" } | { method: "cash" } | { method: "card", cardId: string | null }} Payment
 * @typedef {{ cents: number, currency: "ARS" | "USD" }} Amount
 * @typedef {"amount" | "detail" | "category" | "card" | "debt"} Missing
 *
 * @typedef {object} Context
 * @property {string} today YYYY-MM-DD
 * @property {Category[]} categories the ones not archived
 * @property {Card[]} cards
 * @property {import("./learned.js").Learned} learned
 * @property {"ARS" | "USD"} [currency] the one he chose by hand: then the phrase does not decide it
 *
 * @typedef {object} Reading
 * @property {Amount | null} amount negative when somebody gives him money back
 * @property {string} detail
 * @property {string | null} categoryId
 * @property {"named" | "learned" | "keyword" | "common" | null} categoryFrom
 * @property {string} date YYYY-MM-DD, never after today
 * @property {Payment} payment
 * @property {number} installments
 * @property {Missing[]} missing what he still has to say; empty when it can be saved as finished
 *
 * @typedef {{ text: string, word: string, start: number, end: number, used: boolean }} Token
 * @typedef {{ from: number, to: number, value: number, marked: boolean, dollars: boolean, exact: boolean }} Candidate
 */

const MONTHS = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const WEEKDAYS = "domingo lunes martes miercoles jueves viernes sabado".split(" ");
const DOLLARS = new Set(["dolar", "dolares", "usd", "u$d", "u$s", "us$"]);
const LINKS = new Set(["de", "del", "en", "por", "con", "a", "para", "y"]);
const MEASURES = new Set(["kilo", "kilos", "kg", "litro", "litros", "docena", "docenas", "metro", "metros"]);

const NUMBER_WORDS = new Map(
  /** @type {[string, number][]} */ ([
    ...("cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete " +
      "dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete " +
      "veintiocho veintinueve")
      .split(" ")
      .map((word, value) => [word, value]),
    ...[["un", 1], ["una", 1], ["veintiun", 21], ["veintiuna", 21]],
    ..."treinta cuarenta cincuenta sesenta setenta ochenta noventa".split(" ").map((word, i) => [word, 30 + i * 10]),
    ..."cien doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos"
      .split(" ")
      .map((word, i) => [word, 100 + i * 100]),
    ["ciento", 100],
  ]),
);

/**
 * @param {string} text
 * @param {Context} context
 * @returns {Reading}
 */
export function readPhrase(text, context) {
  const tokens = tokenize(text);
  // The order matters: a day or a number of instalments must not be taken for the amount.
  const { installments, eachAt } = takeInstallments(tokens);
  const date = takeDate(tokens, context.today);
  const payment = takePayment(tokens, context.cards, installments);
  const amount = takeAmount(tokens, installments, eachAt, context.currency);
  const debt = takeDebt(tokens);

  /** @type {Reading} */
  const reading = {
    amount,
    detail: "",
    categoryId: null,
    categoryFrom: null,
    date,
    payment,
    installments,
    missing: [],
  };
  if (debt) {
    reading.detail = debt.detail;
    reading.categoryId = context.categories.find((category) => category.role === "debt")?.id ?? null;
    reading.categoryFrom = reading.categoryId ? "named" : null;
    if (amount && debt.kind === "returned") amount.cents = -amount.cents;
  } else {
    Object.assign(reading, splitDetailAndCategory(text, tokens, context));
  }

  if (!reading.amount) reading.missing.push("amount");
  if (!reading.detail) reading.missing.push("detail");
  if (!reading.categoryId) reading.missing.push("category");
  if (payment.method === "card" && !payment.cardId) reading.missing.push("card");
  if (debt?.kind === "owed") reading.missing.push("debt");
  return reading;
}

// ---------- tokens ----------

/** @param {string} text @returns {Token[]} */
function tokenize(text) {
  const pattern = /u\$[ds](?!\p{L})|us\$|\$|\d+(?:[.,]\d+)*(?:\/\d+)?|\p{L}+|[^\s]/giu;
  return [...text.matchAll(pattern)].map((match) => ({
    text: match[0],
    word: /[$,.;]/.test(match[0]) ? match[0].toLowerCase() : normalize(match[0]) || match[0],
    start: match.index,
    end: match.index + match[0].length,
    used: false,
  }));
}

/** The word at a position, or "" past the ends or where something was already understood. @param {Token[]} tokens @param {number} i */
const wordAt = (tokens, i) => {
  const token = tokens[i];
  return token && !token.used ? token.word : "";
};

/** Marks tokens as understood, so they do not stay in the detail. @param {Token[]} tokens @param {number} from @param {number} to not included */
function use(tokens, from, to) {
  for (const token of tokens.slice(from, to)) token.used = true;
}

/** @param {string} word */
const smallInteger = (word) => (/^\d{1,2}$/.test(word) ? Number(word) : (NUMBER_WORDS.get(word) ?? 0));

/** Moves back over the given words. @param {Token[]} tokens @param {number} from @param {string[]} words */
function back(tokens, from, words) {
  let i = from;
  while (i > 0 && words.includes(wordAt(tokens, i - 1))) i--;
  return i;
}

// ---------- instalments, date and payment ----------

/**
 * `eachAt` is where the amount of each instalment is said ("3 cuotas de 20 mil"), or null.
 * @param {Token[]} tokens
 * @returns {{ installments: number, eachAt: number | null }}
 */
function takeInstallments(tokens) {
  for (let i = 1; i < tokens.length; i++) {
    if (!["cuota", "cuotas"].includes(wordAt(tokens, i))) continue;
    const count = smallInteger(wordAt(tokens, i - 1));
    if (count < 1) continue;
    const eachAt = wordAt(tokens, i + 1) === "de" && numberAt(tokens, i + 2) ? i + 2 : null;
    use(tokens, back(tokens, i - 1, ["en"]), eachAt ?? i + 1);
    return { installments: count, eachAt };
  }
  return { installments: 1, eachAt: null };
}

/** @param {Token[]} tokens @param {string} today @returns {string} */
function takeDate(tokens, today) {
  for (let i = 0; i < tokens.length; i++) {
    const word = wordAt(tokens, i);
    if (word === "hoy" || word === "ayer" || word === "anteayer") {
      const beforeYesterday = word === "ayer" && wordAt(tokens, i - 1) === "de" && wordAt(tokens, i - 2) === "antes";
      use(tokens, beforeYesterday ? i - 2 : i, i + 1);
      return addDays(today, word === "hoy" ? 0 : word === "anteayer" || beforeYesterday ? -2 : -1);
    }

    const article = wordAt(tokens, i - 1) === "dia" ? i - 2 : i - 1;
    const withArticle = ["el", "del"].includes(wordAt(tokens, article));
    const from = withArticle ? article : i;

    if (withArticle && WEEKDAYS.includes(word)) {
      use(tokens, from, wordAt(tokens, i + 1) === "pasado" ? i + 2 : i + 1);
      const daysAgo = (new Date(`${today}T00:00:00Z`).getUTCDay() - WEEKDAYS.indexOf(word) + 7) % 7;
      return addDays(today, -(daysAgo || 7));
    }

    const fraction = /^(\d{1,2}) (\d{1,2})$/.exec(word); // "5/12", normalised
    if (fraction && !MEASURES.has(wordAt(tokens, i + 1))) {
      const date = lastDate(today, Number(fraction[1]), Number(fraction[2]));
      if (date) {
        use(tokens, from, i + 1);
        return date;
      }
    }

    if (!/^\d{1,2}$/.test(word)) continue;
    const month = wordAt(tokens, i + 1) === "de" ? MONTHS.indexOf(wordAt(tokens, i + 2)) + 1 : 0;
    const isAmount = ["mil", "luca", "lucas", "pesos", "millon", "millones"].includes(wordAt(tokens, i + 1)) || isDollars(tokens, i + 1);
    if (!month && (!withArticle || isAmount)) continue;
    const date = lastDate(today, Number(word), month || null);
    if (date) {
      use(tokens, from, month ? i + 3 : i + 1);
      return date;
    }
  }
  return today;
}

/** The last real date with that day (and month) that is not after today. @param {string} today @param {number} day @param {number | null} month @returns {string | null} */
function lastDate(today, day, month) {
  const [year, currentMonth] = /** @type {[number, number]} */ (today.split("-").map(Number));
  const step = month ? 12 : 1;
  // Eight years reach the previous February 29, even around 2100; without a month, a few months are enough.
  for (let back = 0; back <= 96; back += step) {
    const date = new Date(Date.UTC(year, (month ?? currentMonth) - 1 - back, day));
    const iso = date.toISOString().slice(0, 10);
    if (date.getUTCDate() === day && (!month || date.getUTCMonth() === month - 1) && iso <= today) return iso;
  }
  return null;
}

/** @param {string} date @param {number} days */
function addDays(date, days) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** @param {Token[]} tokens @param {Card[]} cards @param {number} installments @returns {Payment} */
function takePayment(tokens, cards, installments) {
  const named = takeNamedCard(tokens, cards);
  if (named) return { method: "card", cardId: named };

  for (let i = 0; i < tokens.length; i++) {
    const word = wordAt(tokens, i);
    if (word === "efectivo") {
      use(tokens, back(tokens, i, ["en", "con"]), i + 1);
      return { method: "cash" };
    }
    if (word === "tarjeta") {
      // "con tarjeta" does not say which one. Any other card ("la tarjeta del subte") is part of the detail.
      const from = back(tokens, i, ["con", "la"]);
      const to = wordAt(tokens, i + 1) === "de" && wordAt(tokens, i + 2) === "credito" ? i + 3 : i + 1;
      const next = tokens[to];
      if (wordAt(tokens, from) !== "con" || LINKS.has(wordAt(tokens, to)) || (next && !next.used && to === i + 1 && /^\p{L}/u.test(next.text))) continue;
      use(tokens, from, to);
      return { method: "card", cardId: null };
    }
    const length = accountLength(tokens, i);
    if (length) {
      use(tokens, back(tokens, i, ["con", "por", "desde"]), i + length);
      return installments > 1 ? { method: "card", cardId: null } : { method: "account" };
    }
  }
  return installments > 1 ? { method: "card", cardId: null } : { method: "account" };
}

/** @param {Token[]} tokens @param {number} i @returns {number} how many tokens name the account, 0 if none */
function accountLength(tokens, i) {
  const word = wordAt(tokens, i);
  if (word === "mercado" && wordAt(tokens, i + 1) === "pago") return 2;
  return ["mercadopago", "mp"].includes(word) || (word === "transferencia" && wordAt(tokens, i - 1) === "por") ? 1 : 0;
}

/** "tarjeta del Ciudad", "tarjeta mercado pago", "con la del Ciudad". @param {Token[]} tokens @param {Card[]} cards @returns {string | null} */
function takeNamedCard(tokens, cards) {
  const filler = ["de", "del", "la", "el", "banco", "mi"];
  for (let i = 0; i < tokens.length; i++) {
    const isCard = wordAt(tokens, i) === "tarjeta";
    const isTheOneOf = wordAt(tokens, i) === "la" && ["de", "del"].includes(wordAt(tokens, i + 1)) && wordAt(tokens, i - 1) === "con";
    if (!isCard && !isTheOneOf) continue;
    let nameAt = i + 1;
    while (filler.includes(wordAt(tokens, nameAt))) nameAt++;
    for (const card of cards) {
      const length = nameLength(tokens, nameAt, cardWords(card.name, filler));
      if (!length) continue;
      use(tokens, back(tokens, i, ["con", "la", "en"]), nameAt + length);
      return card.id;
    }
  }
  return null;
}

/** What identifies a card: its name without "tarjeta", "del"... @param {string} name @param {string[]} filler */
const cardWords = (name, filler) => normalize(name).split(" ").filter((word) => word !== "tarjeta" && !filler.includes(word));

/** How many tokens say that name at that position, 0 if they do not. @param {Token[]} tokens @param {number} at @param {string[]} name */
function nameLength(tokens, at, name) {
  if (!name.length) return 0;
  if (name.every((word, k) => wordAt(tokens, at + k) === word)) return name.length;
  const joined = wordAt(tokens, at);
  return joined && (joined === name.join("") || (joined === "mp" && name.join(" ") === "mercado pago")) ? 1 : 0;
}

// ---------- amount ----------

/** @param {Token[]} tokens @param {number} installments @param {number | null} eachAt @param {Amount["currency"]} [chosen] @returns {Amount | null} */
function takeAmount(tokens, installments, eachAt, chosen) {
  /** @type {Candidate[]} */
  const candidates = [];
  for (let i = 0; i < tokens.length; ) {
    const candidate = numberAt(tokens, i);
    if (candidate) candidates.push(candidate);
    i = candidate ? candidate.to : i + 1;
  }
  // The one in dollars, then the marked one, then the largest.
  candidates.sort(
    (a, b) => Number(b.dollars) - Number(a.dollars) || Number(b.marked) - Number(a.marked) || b.value - a.value,
  );
  const each = candidates.find((candidate) => candidate.from === eachAt);
  const best = each ?? candidates[0];
  if (!best) return null;
  const inDollars = chosen ? chosen === "USD" : best.dollars;
  const cents = centsOf({ ...best, dollars: inDollars || best.dollars }) * (each ? installments : 1);
  if (cents <= 0 || !Number.isSafeInteger(cents)) return null;
  use(tokens, best.from, best.to);
  // "60 mil en 3 cuotas de 20 mil" says the total twice.
  const total = each && candidates.find((candidate) => candidate !== each && centsOf(candidate) === cents);
  if (total) use(tokens, total.from, total.to);
  return { cents, currency: inDollars ? "USD" : "ARS" };
}

/** A bare number under 100 is in thousands (PHR-02). @param {Candidate} candidate */
function centsOf({ value, marked, dollars, exact }) {
  const inThousands = !marked && !dollars && !exact && value < 100;
  return Math.round(value * (inThousands ? 1000 : 1) * 100);
}

/** The number that starts at a position, with its "$", "mil", "pesos" or "dólares". @param {Token[]} tokens @param {number} start @returns {Candidate | null} */
function numberAt(tokens, start) {
  let i = start;
  const dollarsBefore = isDollars(tokens, i);
  const pesosBefore = wordAt(tokens, i) === "$";
  if (dollarsBefore || pesosBefore) i++;

  const number = readNumber(tokens, i);
  if (!number) return null;
  i = number.to;

  const linked = wordAt(tokens, i) === "en" && isDollars(tokens, i + 1) ? i + 1 : i;
  const dollarsAfter = isDollars(tokens, linked) || wordAt(tokens, i) === "verdes";
  const pesosAfter = ["peso", "pesos"].includes(wordAt(tokens, i));
  if (dollarsAfter) i = linked + 1;
  else if (pesosAfter) i++;

  let { value, exact } = number;
  // "12 con 99 dólares" is read as 12 and then "con 99 dólares"; "12 dólares con 99" ends here.
  const cents = wordAt(tokens, i) === "con" && /^\d\d$/.test(wordAt(tokens, i + 1)) ? Number(wordAt(tokens, i + 1)) / 100 : 0;
  const afterCents = i + 2;
  const centsInDollars = isDollars(tokens, afterCents);
  const centsInPesos = ["peso", "pesos"].includes(wordAt(tokens, afterCents));
  const joined = cents > 0 && !number.unit && Number.isInteger(value) && (dollarsAfter || pesosAfter || centsInDollars || centsInPesos);
  if (joined) {
    value += cents;
    exact = true;
    i = centsInDollars || centsInPesos ? afterCents + 1 : afterCents;
  }

  const dollars = dollarsBefore || dollarsAfter || (joined && centsInDollars);
  const marked = pesosBefore || pesosAfter || number.unit || (joined && centsInPesos);
  // "dos cafés": a quantity said in words is an amount only if something marks it.
  if (number.inWords && !marked && !dollars) return null;
  return { from: start, to: i, value, marked, dollars, exact };
}

/** @param {Token[]} tokens @param {number} i */
const isDollars = (tokens, i) => DOLLARS.has(wordAt(tokens, i));

/**
 * "14.000", "catorce mil", "3 mil 500", "1,5 millones".
 * @param {Token[]} tokens @param {number} start
 * @returns {{ to: number, value: number, unit: boolean, inWords: boolean, exact: boolean } | null}
 */
function readNumber(tokens, start) {
  if (wordAt(tokens, start) === "medio" && wordAt(tokens, start + 1) === "millon") {
    return { to: start + 2, value: 5e5, unit: true, inWords: false, exact: false };
  }
  let i = start;
  let total = 0;
  let unit = 0; // the last multiplier read: what follows has to be smaller
  let inWords = true;
  let exact = false;
  for (;;) {
    const group = readGroup(tokens, i);
    // After "3 mil", only a group of three figures or words: in "9 mil 2 cafés" the 2 is a quantity.
    const fits = group && (!unit || (group.value < unit && (group.inWords ? group.value > 1 : /^\d{3}$/.test(wordAt(tokens, i)))));
    const next = fits ? group.to : i;
    const word = wordAt(tokens, next);
    const multiplier = /^millon(es)?$/.test(word) ? 1e6 : word === "mil" || /^lucas?$/.test(word) ? 1e3 : 0;
    const multiplies = multiplier && (!unit || multiplier < unit) && (fits || (word === "mil" && !unit));
    if (!fits && !multiplies) break;
    if (fits) {
      inWords &&= group.inWords;
      exact ||= group.exact;
    }
    total += (fits ? group.value : 1) * (multiplies ? multiplier : 1);
    i = multiplies ? next + 1 : next;
    if (!multiplies) break;
    unit = multiplier;
  }
  if (unit && wordAt(tokens, i) === "y" && wordAt(tokens, i + 1) === "medio") {
    total += unit / 2;
    i += 2;
  }
  return i === start ? null : { to: i, value: total, unit: unit > 0, inWords: inWords && !unit, exact };
}

/**
 * A number without its multiplier: figures, or words under a thousand.
 * @param {Token[]} tokens @param {number} i
 * @returns {{ to: number, value: number, inWords: boolean, exact: boolean } | null}
 */
function readGroup(tokens, i) {
  const word = wordAt(tokens, i);
  if (/^\d/.test(word) && !word.includes(" ")) {
    const following = tokens[i + 1];
    if (/^\d{1,3}$/.test(word) && word !== "0" && following && /^\d{3}$/.test(wordAt(tokens, i + 1))) {
      return { to: i + 2, value: Number(word + following.word), inWords: false, exact: false }; // "14 000"
    }
    return { to: i + 1, value: parseFigures(word), inWords: false, exact: /[.,]\d\d$/.test(word) };
  }
  let value = NUMBER_WORDS.get(word);
  if (value === undefined) return null;
  let to = i + 1;
  if (value >= 100) {
    const rest = NUMBER_WORDS.get(wordAt(tokens, to));
    if (rest !== undefined && rest < 100) {
      value += rest;
      to++;
    }
  }
  const units = NUMBER_WORDS.get(wordAt(tokens, to + 1)) ?? 0;
  if (value % 100 >= 30 && value % 10 === 0 && wordAt(tokens, to) === "y" && units > 0 && units < 10) {
    value += units;
    to += 2;
  }
  return { to, value, inWords: true, exact: false };
}

/** Cents of a figure typed in a field, taken literally; null if there is none. @param {string} text */
export function readFigures(text) {
  const written = text.replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  const cents = written ? Math.round(parseFigures(written) * 100) : 0;
  return cents > 0 && Number.isSafeInteger(cents) ? cents : null;
}

/** "14.000", "14,000", "1.234,56", "35,50". Groups of three figures are thousands. @param {string} figures */
function parseFigures(figures) {
  const parts = figures.split(/[.,]/);
  const last = parts.length > 1 && (parts.at(-1)?.length !== 3 || parts[0] === "0") ? parts.pop() : undefined;
  return Number(parts.join("") + (last === undefined ? "" : `.${last}`));
}

// ---------- debts, until delivery 4 (PHR-12) ----------

/** @param {Token[]} tokens @returns {{ kind: "lent" | "returned" | "owed", detail: string } | null} */
function takeDebt(tokens) {
  const left = tokens.filter((token) => !token.used && /^\p{L}/u.test(token.text));
  const words = left.map((token) => token.word);
  /** The person: one word, with "mi" before it if he said so. @param {number} at */
  const person = (at) => {
    const name = left[at];
    if (!name) return "";
    return name.word === "mi" ? `mi ${left[at + 1]?.text ?? ""}`.trim() : capitalize(name.text);
  };

  const lent = words.indexOf("preste");
  const owed = words.indexOf("debo");
  if (lent >= 0 || owed >= 0) {
    const to = person(words.indexOf("a", Math.max(lent, owed)) + 1);
    if (words.indexOf("a", Math.max(lent, owed)) < 0 || !to) return null;
    return lent >= 0 ? { kind: "lent", detail: `Préstamo a ${to}` } : { kind: "owed", detail: `Le debo a ${to}` };
  }
  const returned = words.indexOf("devolvio");
  if (returned < 1 || words[returned - 1] !== "me") return null;
  const hasMy = words[returned - 3] === "mi";
  const by = returned >= 2 ? person(hasMy ? returned - 3 : returned - 2) : person(returned + 1);
  return by ? { kind: "returned", detail: `Me devolvió ${by}` } : null;
}

// ---------- detail and category ----------

/**
 * @param {string} text @param {Token[]} tokens @param {Context} context
 * @returns {Pick<Reading, "detail" | "categoryId" | "categoryFrom">}
 */
function splitDetailAndCategory(text, tokens, { categories, learned }) {
  let segments = segmentsLeft(tokens);
  const named = takeNamed(segments, categories);
  segments = named?.segments ?? segments;
  const detail = capitalize(segments.map((segment) => written(text, segment)).join(", "));
  if (named) return { detail, categoryId: named.id, categoryFrom: "named" };

  const isActive = (/** @type {string} */ id) => categories.some((category) => category.id === id);
  const phrase = findPhrase(detail, learned, isActive);
  if (phrase) return { detail, categoryId: phrase, categoryFrom: "learned" };

  const words = normalize(detail).split(" ");
  const padded = ` ${words.join(" ")} `;
  const says = (/** @type {string} */ text) => text !== "" && padded.includes(` ${text} `);

  // His key words (CAT-09). With the ones of two categories, the app asks.
  const withKeyword = categories.filter(({ keywords }) => keywords?.some((word) => says(normalize(word))));
  if (withKeyword.length > 1) return { detail, categoryId: null, categoryFrom: null };
  if (withKeyword[0]) return { detail, categoryId: withKeyword[0].id, categoryFrom: "keyword" };

  const known = findWords(detail, learned, isActive);
  if (known) return { detail, categoryId: known, categoryFrom: "learned" };

  const byName = new Map(categories.map((category) => [normalize(category.name), category.id]));
  for (const word of words) {
    if (!COMMON_WORDS.has(word)) continue;
    const his = byName.get(word); // "carnicería" is common, unless he has that one
    if (his) return { detail, categoryId: his, categoryFrom: "named" };
    const id = byName.get(COMMON_WORDS.get(word) ?? "");
    if (id) return { detail, categoryId: id, categoryFrom: "common" };
  }
  // Named in passing: "cena con amigos". It comes last, so that "pizza en casa" is not Casa.
  const mentioned = [...byName].find(([name]) => says(name));
  return mentioned ? { detail, categoryId: mentioned[1], categoryFrom: "named" } : { detail, categoryId: null, categoryFrom: null };
}

/** What nothing used, cut at the commas and without the words that were left hanging. @param {Token[]} tokens @returns {Token[][]} */
function segmentsLeft(tokens) {
  /** @type {Token[][]} */
  const segments = [[]];
  /** @type {Token | undefined} */
  let previous;
  for (const token of tokens) {
    const segment = /** @type {Token[]} */ (segments.at(-1));
    if (token.used) {
      while (LINKS.has(segment.at(-1)?.word ?? "")) segment.pop(); // "la pizza de [ayer]"
    } else if (/^[,.;:]$/.test(token.text)) {
      segments.push([]);
    } else if (!segment.length && LINKS.has(token.word) && (!previous || previous.used || segments.length === 1)) {
      // "[14 mil] en pollo"
    } else if (segments.length === 1 && !segment.length && /^(gaste|compre|pague)$/.test(token.word)) {
      // "gasté ..."
    } else {
      segment.push(token);
    }
    previous = token;
  }
  return segments.filter((segment) => segment.some((token) => /[\p{L}\p{N}]/u.test(token.text)));
}

/** The text of a segment as he wrote it. @param {string} text @param {Token[]} segment */
const written = (text, segment) =>
  segment.reduce((result, token, i) => {
    const previous = segment[i - 1];
    return result + (previous && previous.end !== token.start ? " " : "") + text.slice(token.start, token.end);
  }, "");

/**
 * The category he names or, if he also names one inside it, that one: "pizza, salidas, amigos" (CAT-07).
 * @param {Token[][]} segments @param {Category[]} categories
 */
function takeNamed(segments, categories) {
  const named = takeNamedCategory(segments, categories);
  const category = categories.find(({ id }) => id === named?.id);
  if (!named || !category) return null;
  const family = categories.filter(({ id, parentId }) => (category.parentId ? id === category.parentId : parentId === category.id));
  const other = takeNamedCategory(named.segments, family);
  return other ? { id: category.parentId ? category.id : other.id, segments: other.segments } : named;
}

/**
 * A category he names: "categoría casa", between commas, or at one end of the phrase.
 * @param {Token[][]} segments @param {Category[]} categories
 * @returns {{ id: string, segments: Token[][] } | null}
 */
function takeNamedCategory(segments, categories) {
  const names = categories
    .map((category) => ({ id: category.id, words: normalize(category.name).split(" ") }))
    .sort((a, b) => b.words.length - a.words.length);

  /** The segments without some tokens, or as they were if nothing would be left. @param {string} id @param {number} at @param {number} from @param {number} to */
  const without = (id, at, from, to) => {
    const rest = segments.map((segment, k) => (k === at ? segment.filter((_, i) => i < from || i >= to) : segment)).filter((s) => s.length);
    return { id, segments: rest.length ? rest : segments };
  };

  for (const [at, segment] of segments.entries()) {
    const i = segment.findIndex((token) => token.word === "categoria");
    const name = i < 0 ? undefined : names.find(({ words }) => says(segment, i + 1, words));
    if (name) return without(name.id, at, i, i + 1 + name.words.length);
  }
  for (const [at, segment] of segments.entries()) {
    const name = names.find(({ words }) => words.length === segment.length && says(segment, 0, words));
    if (name) return without(name.id, at, 0, segment.length);
  }
  for (const [at, segment] of segments.entries()) {
    for (const { id, words } of names) {
      const end = segment.length - words.length;
      if (end > 0 && says(segment, end, words) && !LINKS.has(segment[end - 1]?.word ?? "")) return without(id, at, end, segment.length);
      if (end > 0 && says(segment, 0, words) && !LINKS.has(segment[words.length]?.word ?? "")) return { id, segments };
    }
  }
  return null;
}

/** @param {Token[]} segment @param {number} at @param {string[]} words */
const says = (segment, at, words) => at >= 0 && words.every((word, k) => segment[at + k]?.word === word);

/** @param {string} text */
const capitalize = (text) => text.charAt(0).toLocaleUpperCase("es") + text.slice(1);
