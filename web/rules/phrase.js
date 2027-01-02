// Reads a phrase such as "14 mil, pollo con papas, amigos" and splits it into the data of an expense
// (docs/specs/phrase.md). Fixed rules, no AI. Pure: today, the categories, the cards and what was learned come as
// arguments (ADR-0016), so the phone and the server give the same answer.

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
 * @property {{ name: string, isOwed: boolean, owesHim?: boolean, categoryId?: string | null }[]} [people] the ones he already has,
 *   whether he owes them, in which category that counts, and whether they owe him. Without it the phrase is not split between
 *   people, because the one who asks cannot save it
 *
 * @typedef {object} Reading
 * @property {Amount | null} amount negative when somebody gives him money back
 * @property {string} detail
 * @property {string | null} categoryId
 * @property {"named" | "learned" | "keyword" | null} categoryFrom
 * @property {string} date YYYY-MM-DD, never after today
 * @property {Payment} payment
 * @property {number} installments
 * @property {{ person: string, cents: number }[]} shares what each one owes him of this expense (PHR-14)
 * @property {Debt | null} debt with whom, if it is not an expense but a debt (DEBT-01)
 * @property {string | null} dueOn when he has to pay what he owes (DEBT-05)
 * @property {Missing[]} missing what he still has to say; empty when it can be saved as finished
 *
 * @typedef {{ kind: "lent" | "returned" | "borrowed" | "paid" | "owed", person: string }} Debt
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
  const dueOn = context.people && tokens.some(({ word }) => word === "debo") ? takeDue(tokens, context.today) : null;
  const date = takeDate(tokens, context.today);
  const payment = takePayment(tokens, context.cards, installments);
  const parts = context.people ? takeParts(tokens, context, eachAt) : null;
  const amount = takeAmount(tokens, installments, eachAt, context.currency);
  const shares = amount && parts ? sharesOf(parts, amount) : [];
  const debt = takeDebt(tokens, context.people);

  /** @type {Reading} */
  const reading = {
    amount,
    detail: "",
    categoryId: null,
    categoryFrom: null,
    date,
    payment,
    installments,
    shares,
    debt: debt && { kind: debt.kind, person: debt.person },
    dueOn,
    missing: [],
  };
  // What he owes can say what it was and its category (DEBT-04); the others are only in Deuda.
  if (!debt || (debt.kind === "owed" && context.people)) {
    Object.assign(reading, splitDetailAndCategory(text, tokens, context, shares.map(({ person }) => person)));
  }
  if (debt) {
    reading.detail ||= debt.detail;
    if (!reading.categoryId) {
      reading.categoryId = context.categories.find((category) => category.role === "debt")?.id ?? null;
      reading.categoryFrom = reading.categoryId ? "named" : null;
    }
    if (amount && (debt.kind === "returned" || debt.kind === "borrowed")) amount.cents = -amount.cents;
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

/** "para el 20/2", "para el 10", "para el 20 de enero": the next one (DEBT-05). @param {Token[]} tokens @param {string} today */
function takeDue(tokens, today) {
  for (let i = 0; i < tokens.length; i++) {
    if (wordAt(tokens, i) !== "para" || wordAt(tokens, i + 1) !== "el") continue;
    const [day = "", said] = wordAt(tokens, i + 2).split(" ");
    if (!/^\d{1,2}$/.test(day)) continue;
    const named = wordAt(tokens, i + 3) === "de" ? MONTHS.indexOf(wordAt(tokens, i + 4)) + 1 : 0;
    const date = nextDate(today, Number(day), said ? Number(said) : named || null);
    if (!date) continue;
    use(tokens, i, named ? i + 5 : i + 3);
    return date;
  }
  return null;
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

/** The first one that is not before today. @param {string} today @param {number} day @param {number | null} month @returns {string | null} */
function nextDate(today, day, month) {
  const [year, currentMonth] = /** @type {[number, number]} */ (today.split("-").map(Number));
  for (let ahead = 0; ahead <= 96; ahead += month ? 12 : 1) {
    const date = new Date(Date.UTC(year, (month ?? currentMonth) - 1 + ahead, day));
    const iso = date.toISOString().slice(0, 10);
    if (date.getUTCDate() === day && (!month || date.getUTCMonth() === month - 1) && iso >= today) return iso;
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
  const candidates = numbersIn(tokens);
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

/** @param {Token[]} tokens */
function numbersIn(tokens) {
  /** @type {Candidate[]} */
  const candidates = [];
  for (let i = 0; i < tokens.length; ) {
    const candidate = numberAt(tokens, i);
    if (candidate) candidates.push(candidate);
    i = candidate ? candidate.to : i + 1;
  }
  return candidates;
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

// ---------- the parts of an expense (PHR-14) ----------

/**
 * @typedef {{ equal: number, names: string[] } | { said: { person: string, number: Candidate }[] }} Parts
 *   in so many equal parts, or the amount he said for each one
 */

/** @param {Token[]} tokens @param {Context} context @param {number | null} eachAt @returns {Parts | null} */
function takeParts(tokens, context, eachAt) {
  return takeEqualParts(tokens, context) ?? takeSaidParts(tokens, context, eachAt);
}

/** "a medias con Juan", "mitad con Juan", "entre 3 con Juan y Caro", "entre Juan, Caro y yo". @param {Token[]} tokens @param {Context} context @returns {Parts | null} */
function takeEqualParts(tokens, context) {
  for (let i = 0; i < tokens.length; i++) {
    const word = wordAt(tokens, i);
    const isHalf = word === "medias" || word === "mitad";
    if (!isHalf && word !== "entre") continue;
    const count = isHalf ? 0 : smallInteger(wordAt(tokens, i + 1));
    const at = isHalf || count ? (wordAt(tokens, i + (count ? 2 : 1)) === "con" ? i + (count ? 3 : 2) : -1) : i + 1;
    const people = at < 0 ? null : peopleAt(tokens, at, context, isHalf || count > 0);
    // "entre" alone says "and me" at the end: "entre la cocina y el baño" does not split anything.
    if (!people || (!isHalf && !count && !people.withMe) || (count && count <= people.names.length)) continue;
    use(tokens, isHalf ? back(tokens, i, ["a", "la"]) : i, people.to);
    return { equal: count || people.names.length + 1, names: people.names };
  }
  return null;
}

/**
 * The people named from a position on: "Juan, Caro y mi hermano".
 * @param {Token[]} tokens @param {number} at @param {Context} context @param {boolean} anyName whether the first one is a
 *   name even if it is in lower case and new
 * @returns {{ names: string[], to: number, withMe: boolean } | null}
 */
function peopleAt(tokens, at, context, anyName) {
  /** @type {string[]} */
  const names = [];
  let to = at;
  let withMe = false;
  for (let i = at; ; i++) {
    const link = names.length ? (tokens[i - 1]?.word ?? "") : "";
    if (link === "y" && wordAt(tokens, i) === "yo") {
      withMe = true;
      to = i + 1;
      break;
    }
    const person = personAt(tokens, i, context, anyName && link !== ",");
    if (!person) break;
    names.push(person.name);
    to = person.to;
    i = to;
    if (!["y", ","].includes(wordAt(tokens, to))) break;
  }
  return names.length ? { names, to, withMe } : null;
}

/**
 * One he already has, one written with a capital letter or, if `anyName`, any word.
 * @param {Token[]} tokens @param {number} at @param {Context} context @param {boolean} [anyName]
 * @returns {{ name: string, to: number } | null}
 */
function personAt(tokens, at, { people = [], categories }, anyName = false) {
  const first = wordAt(tokens, at);
  for (const { name } of people) {
    const words = normalize(name).split(" ");
    if (words.every((word, k) => wordAt(tokens, at + k) === word)) return { name, to: at + words.length };
  }
  const text = tokens[at]?.text ?? "";
  if (!first || !/^\p{L}/u.test(text) || LINKS.has(first)) return null;
  if (first === "mi") return wordAt(tokens, at + 1) ? { name: `Mi ${tokens[at + 1]?.text}`, to: at + 2 } : null;
  const isName = anyName || (at > 0 && /^\p{Lu}/u.test(text));
  return isName && !categories.some(({ name }) => normalize(name) === first) ? { name: capitalize(text), to: at + 1 } : null;
}

/** "20 mil Juan y 20 mil Caro", "Juan 20 mil", "Juan y Caro me deben 20 mil cada uno". @param {Token[]} tokens @param {Context} context @param {number | null} eachAt @returns {Parts | null} */
function takeSaidParts(tokens, context, eachAt) {
  const numbers = numbersIn(tokens).filter(({ from }) => from !== eachAt);
  if (numbers.length < 2) return null;
  /** @type {{ person: string, number: Candidate, from: number, to: number }[]} */
  const said = [];
  for (const number of numbers) {
    const before = peopleBefore(tokens, number.from, context);
    if (before) {
      const to = wordAt(tokens, number.to) === "cada" ? number.to + 2 : number.to;
      said.push(...before.names.map((person) => ({ person, number, from: before.from, to })));
      continue;
    }
    const at = ["de", "para", "a"].includes(wordAt(tokens, number.to)) ? number.to + 1 : number.to;
    const person = personAt(tokens, at, context);
    if (person) said.push({ person: person.name, number, from: number.from, to: person.to });
  }
  // One of the numbers is the whole amount.
  const dollars = numbers.some((one) => one.dollars);
  const inCents = (/** @type {Candidate} */ one) => centsOf({ ...one, dollars });
  const whole = Math.max(...numbers.filter((one) => !said.some(({ number }) => number === one)).map(inCents));
  if (!said.length || said.reduce((sum, { number }) => sum + inCents(number), 0) > whole) return null;
  for (const { from, to } of said) use(tokens, wordAt(tokens, from - 1) === "y" ? from - 1 : from, to);
  return { said };
}

/** The people right before a number: "Juan", "Juan me debe", "Juan y Caro me deben". @param {Token[]} tokens @param {number} at @param {Context} context */
function peopleBefore(tokens, at, context) {
  const end = ["debe", "deben"].includes(wordAt(tokens, at - 1)) ? back(tokens, at - 1, ["me"]) : at;
  for (let from = 0; from < end; from++) {
    const isStart = from === 0 || tokens[from - 1]?.used || /^(y|[,.;:])$/.test(tokens[from - 1]?.text ?? "");
    const people = isStart ? peopleAt(tokens, from, context, end < at) : null;
    if (people && people.to === end) return { names: people.names, from };
  }
  return null;
}

/** What each one owes him; the cents that do not divide are his. @param {Parts} parts @param {Amount} amount */
function sharesOf(parts, { cents, currency }) {
  if ("equal" in parts) return parts.names.map((person) => ({ person, cents: Math.floor(cents / parts.equal) }));
  return parts.said.map(({ person, number }) => ({ person, cents: centsOf({ ...number, dollars: number.dollars || currency === "USD" }) }));
}

// ---------- debts (PHR-12, DEBT-01) ----------

/** @param {Token[]} tokens @param {Context["people"]} people @returns {(Debt & { detail: string }) | null} */
function takeDebt(tokens, people) {
  const left = tokens.filter((token) => !token.used && /^\p{L}/u.test(token.text));
  const words = left.map((token) => token.word);
  /** The person: one word, with "mi" before it if he said so. @param {number} at */
  const person = (at) => {
    const name = left[at];
    if (!name) return "";
    const said = name.word === "mi" ? `Mi ${left[at + 1]?.text ?? ""}`.trim() : capitalize(name.text);
    return people?.find((one) => normalize(one.name) === normalize(said))?.name ?? said;
  };
  const inText = (/** @type {string} */ name) => name.replace(/^Mi /, "mi ");

  const given = words.findIndex((word, at) => word === "preste" || word === "debo" || (people && /^(pague|devolvi)$/.test(word) && words[at - 1] === "le"));
  if (given >= 0) {
    const at = words.indexOf("a", given) + 1;
    const to = at ? person(at) : "";
    if (!to) return null;
    if (words[given] === "preste") return { kind: "lent", person: to, detail: `Préstamo a ${inText(to)}` };
    if (words[given] === "debo") {
      // What is left says what it was: "le debo 50 mil a Pablo [de una entrada]".
      for (const token of left.slice(back(left, given, ["le"]), given + 1)) token.used = true;
      for (const token of left.slice(at - 1, words[at] === "mi" ? at + 2 : at + 1)) token.used = true;
      return { kind: "owed", person: to, detail: `Le debo a ${inText(to)}` };
    }
    // Paying somebody he owes nothing is an expense like any other.
    return people?.some(({ name, isOwed }) => isOwed && name === to) ? { kind: "paid", person: to, detail: `Le pagué a ${inText(to)}` } : null;
  }
  const received = words.findIndex((word, at) => (word === "devolvio" || (people && word === "presto")) && words[at - 1] === "me");
  if (received < 0) return null;
  const hasMy = words[received - 3] === "mi";
  const by = received >= 2 ? person(hasMy ? received - 3 : received - 2) : person(received + 1);
  if (!by) return null;
  return words[received] === "devolvio"
    ? { kind: "returned", person: by, detail: `Me devolvió ${inText(by)}` }
    : { kind: "borrowed", person: by, detail: `Me prestó ${inText(by)}` };
}

// ---------- detail and category ----------

/**
 * @param {string} text @param {Token[]} tokens @param {Context} context
 * @param {string[]} [people] the ones of its parts: the detail no longer names them, and his key words may (CAT-09)
 * @returns {Pick<Reading, "detail" | "categoryId" | "categoryFrom">}
 */
function splitDetailAndCategory(text, tokens, { categories, learned }, people = []) {
  let segments = segmentsLeft(tokens);
  const named = takeNamed(segments, categories);
  segments = named?.segments ?? segments;
  const detail = capitalize(segments.map((segment) => written(text, segment)).join(", "));
  if (named) return { detail, categoryId: named.id, categoryFrom: "named" };

  const isActive = (/** @type {string} */ id) => categories.some((category) => category.id === id);
  const phrase = findPhrase(detail, learned, isActive);
  if (phrase) return { detail, categoryId: phrase, categoryFrom: "learned" };

  const padded = ` ${normalize([detail, ...people].join(" "))} `;
  const says = (/** @type {string} */ text) => text !== "" && padded.includes(` ${text} `);

  // His key words (CAT-09). With the ones of two categories, the app asks.
  const withKeyword = categories.filter(({ keywords }) => keywords?.some((word) => says(normalize(word))));
  if (withKeyword.length > 1) return { detail, categoryId: null, categoryFrom: null };
  if (withKeyword[0]) return { detail, categoryId: withKeyword[0].id, categoryFrom: "keyword" };

  const known = findWords(detail, learned, isActive);
  if (known) return { detail, categoryId: known, categoryFrom: "learned" };

  // Named in passing: "cena con amigos". It comes last: what he taught the app says more.
  const mentioned = categories.find(({ name }) => says(normalize(name)));
  return mentioned ? { detail, categoryId: mentioned.id, categoryFrom: "named" } : { detail, categoryId: null, categoryFrom: null };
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
