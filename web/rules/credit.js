// What he has to pay, when it is due and in which month it counts (docs/specs/credit.md). Pure functions (ADR-0016):
// neither the instalments nor the totals are stored (ADR-0018). Amounts are integer cents (ADR-0017).

import { pesosOf } from "./expense.js";
import { nameMonth } from "./month.js";

/**
 * A month here is YYYY-MM: for a card, the one its statement closes in; for the rest, the one it is due in.
 *
 * @typedef {object} CardDates they hold from the statement that closes in `from` on (CRED-02)
 * @property {string} from
 * @property {number} closingDay
 * @property {number} dueDay
 * @property {number | null} dollarsDay when he pays its dollars; null if it is with the pesos (CRED-04)
 *
 * @typedef {object} Statement
 * @property {string} month
 * @property {string} closesOn
 * @property {string} dueOn
 * @property {string} dollarsOn
 *
 * @typedef {"ARS" | "USD"} Currency
 *
 * @typedef {object} Purchase
 * @property {string} id
 * @property {string | null} detail
 * @property {string | null} categoryId
 * @property {string} date
 * @property {{ cents: number, currency: Currency } | null} amount
 * @property {number | null} pesosCents
 * @property {{ method: "account" | "cash" | "card", cardId?: string | null }} payment
 * @property {number} installments
 * @property {{ categoryId: string | null, cents: number }[]} [parts] where it counts, if a part is with somebody (EXP-07)
 * @property {string | null} [fromMonth] the first statement of the instalments that come from before Guita (CRED-14)
 *
 * @typedef {object} Recurring
 * @property {string} id
 * @property {string | null} detail
 * @property {string | null} categoryId
 * @property {{ method: "account" | "cash" | "card", cardId?: string | null }} payment
 * @property {Currency} currency
 * @property {number | null} day when it is due, if it does not go on a card
 * @property {string} fromMonth
 * @property {string | null} untilMonth the last one, if he stopped it
 * @property {{ from: string, cents: number }[]} amounts oldest first; each one holds from its month on
 *
 * @typedef {object} Mark a payment he made
 * @property {string | null} cardId
 * @property {string | null} recurringId
 * @property {string} month
 * @property {Currency} currency
 * @property {string} paidOn
 * @property {number | null} pesosCents what it cost, if it was not what the app said
 * @property {string} id
 * @property {number} version
 *
 * @typedef {object} Due what he owes somebody until a day (DEBT-05)
 * @property {string} id
 * @property {string | null} detail
 * @property {string | null} categoryId
 * @property {string} dueOn
 * @property {Currency} currency
 * @property {number} leftCents
 *
 * @typedef {object} PaymentLine
 * @property {"purchase" | "recurring" | "charges" | "debt"} kind
 * @property {string | null} id
 * @property {string | null} detail
 * @property {string | null} categoryId null for the charges: they go to the category with that role
 * @property {string | null} date the day of the purchase
 * @property {number} number which instalment
 * @property {number} of
 * @property {number} cents in the currency of the payment
 * @property {number} pesosCents
 * @property {{ categoryId: string | null, cents: number }[]} [parts] the ones of the purchase
 *
 * @typedef {object} Payment
 * @property {string | null} cardId
 * @property {string | null} recurringId
 * @property {string | null} debtId paying it is an expense with that person, so it has no mark (ADR-0025)
 * @property {string} month
 * @property {Currency} currency
 * @property {string | null} closesOn
 * @property {string | null} dueOn null if it has no date
 * @property {string | null} paidOn
 * @property {{ id: string, version: number } | null} mark to correct or undo it
 * @property {number} cents in its currency
 * @property {number} estimatedCents in pesos, before he said what it cost
 * @property {number} pesosCents what it counts
 * @property {PaymentLine[]} lines
 */

const lastDate = (/** @type {number} */ year, /** @type {number} */ month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** That day of the month, or the last one if the month is shorter. @param {string} month @param {number} day */
function dayIn(month, day) {
  const [year = 0, number = 0] = month.split("-").map(Number);
  return `${month}-${String(Math.min(day, lastDate(year, number))).padStart(2, "0")}`;
}

/** @param {string} month @param {number} count */
export function addMonths(month, count) {
  const [year = 0, number = 0] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** The value that holds in a month: the last one before it, or the first one there is. @template {{ from: string }} T @param {T[]} values @param {string} month */
export const holdingIn = (values, month) => values.findLast(({ from }) => from <= month) ?? values[0];

/** The statement of a card that closes in a month. @param {string} month @param {CardDates[]} dates oldest first, at least one @returns {Statement} */
export function statementIn(month, dates) {
  const { closingDay, dueDay, dollarsDay } = /** @type {CardDates} */ (holdingIn(dates, month));
  const after = (/** @type {number} */ day) => dayIn(day > closingDay ? month : addMonths(month, 1), day);
  return { month, closesOn: dayIn(month, closingDay), dueOn: after(dueDay), dollarsOn: after(dollarsDay ?? dueDay) };
}

/** The statement a purchase goes into: the first one that closes that day or later (CRED-09). @param {string} day @param {CardDates[]} dates */
export function statementOf(day, dates) {
  const month = day.slice(0, 7);
  const statement = statementIn(month, dates);
  return day <= statement.closesOn ? statement : statementIn(addMonths(month, 1), dates);
}

/** The cents left go in the first one (CRED-13). @param {number} cents @param {number} count @returns {number[]} */
export function installmentsOf(cents, count) {
  const each = Math.trunc(cents / count);
  return Array.from({ length: count }, (_, index) => (index ? each : cents - each * (count - 1)));
}

/** A total in parts as large as each one weighs, without losing a cent (CRED-15). @param {number} total @param {number[]} weights */
export function shareOut(total, weights) {
  const all = weights.reduce((sum, one) => sum + one, 0);
  const parts = weights.map((one) => (all ? Math.trunc((total * one) / all) : 0));
  return parts.map((part, index) => (index ? part : total - parts.slice(1).reduce((sum, one) => sum + one, 0)));
}

/**
 * Everything he has to pay or already paid, by date; what has no date goes last.
 * @param {object} data
 * @param {{ id: string, dates: CardDates[] }[]} data.cards one without dates has no payments yet (CRED-11)
 * @param {Purchase[]} data.expenses
 * @param {Recurring[]} data.recurring
 * @param {{ cardId: string, month: string, cents: number }[]} data.charges taxes and charges he copied (CRED-06)
 * @param {Mark[]} data.marks
 * @param {string} data.until the last month of what repeats
 * @param {{ cents: number } | null} data.rate of today, for what repeats in dollars and what he owes in dollars
 * @param {Due[]} [data.owed]
 * @returns {Payment[]}
 */
export function paymentsOf({ cards, expenses, recurring, charges, marks, until, rate, owed = [] }) {
  /** @type {Map<string, Payment>} */
  const payments = new Map();
  const datesOf = new Map(cards.filter(({ dates }) => dates.length).map(({ id, dates }) => [id, dates]));

  /** @param {Pick<Payment, "cardId" | "recurringId" | "debtId" | "month" | "currency">} which @param {{ closesOn: string | null, dueOn: string | null }} days @param {PaymentLine} line */
  const add = (which, days, line) => {
    const key = [which.cardId, which.recurringId, which.debtId, which.month, which.currency].join("|");
    const payment = payments.get(key) ?? { ...which, ...days, paidOn: null, mark: null, cents: 0, estimatedCents: 0, pesosCents: 0, lines: [] };
    payment.lines.push(line);
    payments.set(key, payment);
  };
  /** @param {string} cardId @param {string} month @param {Currency} currency @param {PaymentLine} line */
  const addToCard = (cardId, month, currency, line) => {
    const { closesOn, dueOn, dollarsOn } = statementIn(month, /** @type {CardDates[]} */ (datesOf.get(cardId)));
    add({ cardId, recurringId: null, debtId: null, month, currency }, { closesOn, dueOn: currency === "USD" ? dollarsOn : dueOn }, line);
  };

  for (const { id, detail, categoryId, date, amount, pesosCents, payment, installments, fromMonth, parts } of expenses) {
    const dates = payment.cardId ? datesOf.get(payment.cardId) : undefined;
    if (payment.method !== "card" || !payment.cardId || !dates || !amount) continue;
    const first = fromMonth ?? statementOf(date, dates).month;
    const own = installmentsOf(amount.cents, installments);
    const inPesos = installmentsOf(pesosCents ?? 0, installments);
    for (const [index, cents] of own.entries()) {
      const line = { id, detail, categoryId, date, number: index + 1, of: own.length, cents, pesosCents: inPesos[index] ?? 0, ...(parts && { parts }) };
      addToCard(payment.cardId, addMonths(first, index), amount.currency, { kind: "purchase", ...line });
    }
  }

  for (const { id, detail, categoryId, currency, payment, day, fromMonth, untilMonth, amounts } of recurring) {
    const cardId = payment.method === "card" ? (payment.cardId ?? "") : null;
    if (cardId !== null && !datesOf.has(cardId)) continue;
    for (let month = fromMonth; month <= until && month <= (untilMonth ?? until); month = addMonths(month, 1)) {
      const cents = holdingIn(amounts, month)?.cents ?? 0;
      const pesosCents = pesosOf({ amount: { cents, currency }, rate }) ?? 0;
      /** @type {PaymentLine} */
      const line = { kind: "recurring", id, detail, categoryId, date: null, number: 1, of: 1, cents, pesosCents };
      if (cardId) addToCard(cardId, month, currency, line);
      else add({ cardId: null, recurringId: id, debtId: null, month, currency }, { closesOn: null, dueOn: day === null ? null : dayIn(month, day) }, line);
    }
  }

  for (const { cardId, month, cents } of charges) {
    if (!cents || !datesOf.has(cardId)) continue;
    addToCard(cardId, month, "ARS", { kind: "charges", id: null, detail: null, categoryId: null, date: null, number: 1, of: 1, cents, pesosCents: cents });
  }

  for (const { id, detail, categoryId, dueOn, currency, leftCents: cents } of owed) {
    const pesosCents = pesosOf({ amount: { cents, currency }, rate }) ?? 0;
    const line = { id, detail, categoryId, date: null, number: 1, of: 1, cents, pesosCents };
    add({ cardId: null, recurringId: null, debtId: id, month: dueOn.slice(0, 7), currency }, { closesOn: null, dueOn }, { kind: "debt", ...line });
  }

  for (const payment of payments.values()) {
    const { lines } = payment;
    const mark = marks.find((one) => one.cardId === payment.cardId && one.recurringId === payment.recurringId && one.month === payment.month && one.currency === payment.currency);
    payment.paidOn = mark?.paidOn ?? null;
    payment.mark = mark ? { id: mark.id, version: mark.version } : null;
    payment.cents = lines.reduce((sum, { cents }) => sum + cents, 0);
    payment.estimatedCents = lines.reduce((sum, { pesosCents }) => sum + pesosCents, 0);
    payment.pesosCents = mark?.pesosCents ?? payment.estimatedCents;
    if (typeof mark?.pesosCents === "number") {
      const parts = shareOut(mark.pesosCents, lines.map(({ cents }) => cents));
      payment.lines = lines.map((line, index) => ({ ...line, pesosCents: parts[index] ?? 0 }));
    }
  }
  const order = (/** @type {Payment} */ { dueOn, month }) => dueOn ?? `${month}-99`;
  return [...payments.values()].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

/** The middle of a month: whatever day he is paid, it falls in his month with that name (CRED-03, without a day). */
const MIDDLE = 16;

/**
 * The day a payment counts, which says in which of his months it is: the day he paid it or, until then, the day it is due.
 * What was not paid when a new month started goes to the new one (CRED-08, CRED-19).
 * @param {Pick<Payment, "dueOn" | "paidOn" | "month">} payment @param {{ startedOn: string }[]} months
 */
export function countsOn({ dueOn, paidOn, month }, months) {
  if (paidOn) return paidOn;
  const day = dueOn ?? dayIn(month, MIDDLE);
  const started = months.map(({ startedOn }) => startedOn).sort().at(-1);
  return started && started > day ? started : day;
}

/**
 * @typedef {object} Span one of his months
 * @property {string} from
 * @property {string} to the open month ends the day before he is likely to be paid again
 * @property {{ startedOn: string }[]} months the ones that had started by then
 */
/** The payments that count in a month (BUD-20). @template {Pick<Payment, "dueOn" | "paidOn" | "month">} T @param {T[]} payments @param {Span} span */
export const paymentsIn = (payments, { from, to, months }) =>
  payments.filter((one) => {
    const day = countsOn(one, months);
    return day >= from && day <= to;
  });

/**
 * The same, line by line (BUD-22).
 * @param {Payment[]} payments @param {Span & { chargesId: string | null }} month `chargesId` is the category "Cargos de tarjeta"
 */
export const countedIn = (payments, { chargesId, ...span }) =>
  paymentsIn(payments, span).flatMap(({ lines, paidOn }) =>
    lines.flatMap(({ kind, categoryId, pesosCents, parts }) => {
      const paid = paidOn !== null;
      if (!parts) return [{ categoryId: kind === "charges" ? chargesId : categoryId, pesosCents, paid }];
      const shared = shareOut(pesosCents, parts.map(({ cents }) => cents));
      return parts.map((part, index) => ({ categoryId: part.categoryId, pesosCents: shared[index] ?? 0, paid }));
    }),
  );

const nextDay = (/** @type {string} */ day, count = 1) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * What was due before `today` and he did not mark: what "Cobré" asks about (BUD-24).
 * @template {Payment} T
 * @param {T[]} payments @param {string} today
 */
export const lateOn = (payments, today) => payments.filter((one) => !one.paidOn && countsOn(one, []) < today);

/**
 * The day of a payment that he says he had already made when a new month starts: when it was due or, if that was before the
 * month that ends, the last day of that month (BUD-24).
 * @param {Payment} payment @param {{ from: string | null, startsOn: string }} months the first day of each one
 */
export const paidBefore = (payment, { from, startsOn }) => {
  const day = countsOn(payment, []);
  return from && day < from ? nextDay(startsOn, -1) : day;
};

/**
 * How much is due in each of the next months, if he is paid on the same day as the last time (CRED-05).
 * @param {Payment[]} payments
 * @param {{ startedOn: string, months: { startedOn: string }[], today: string, count: number }} now `startedOn` is the last
 *   day he was paid or, before the first one, the 1st of the month
 */
export function comingMonths(payments, { startedOn, months, today, count }) {
  const day = Number(startedOn.slice(8));
  /** @type {string[]} */
  const starts = [];
  for (let n = 1; starts.length <= count; n++) {
    const start = dayIn(addMonths(startedOn.slice(0, 7), n), day);
    if (start > today) starts.push(start);
    // He should have been paid already: the open month lasts until today.
    else if (dayIn(addMonths(startedOn.slice(0, 7), n + 1), day) > today) starts.push(nextDay(today));
  }
  return starts.slice(0, count).map((startsOn, index) => {
    const to = nextDay(/** @type {string} */ (starts[index + 1]), -1);
    const its = payments.filter((one) => {
      const counts = countsOn(one, months);
      return counts >= startsOn && counts <= to;
    });
    return { startsOn, name: nameMonth(startsOn), pesosCents: its.reduce((sum, { pesosCents }) => sum + pesosCents, 0), payments: its };
  });
}

/** What is due that calendar month of purchases in instalments, of all the cards (CRED-18). @param {Payment[]} payments @param {string} month @param {string} [without] a purchase */
export const installmentsDue = (payments, month, without) =>
  payments
    .filter(({ dueOn }) => dueOn?.startsWith(month))
    .flatMap(({ lines }) => lines.filter(({ kind, of, id }) => kind === "purchase" && of > 1 && id !== without))
    .reduce((sum, { pesosCents }) => sum + pesosCents, 0);

/**
 * What goes against his rules in a purchase; it warns, it does not stop him (CRED-07, CRED-18).
 * @param {Purchase & { repeats?: boolean }} purchase
 * @param {object} data
 * @param {{ largeCents: number | null, limitCents: number | null, dollars: boolean, subscriptions: boolean }} data.rules null
 *   is a rule he left empty; the other two say whether a small one is allowed if it is like that
 * @param {Payment[]} data.payments
 * @param {CardDates[]} data.dates the ones of the card of the purchase
 * @returns {({ rule: "large", pesosCents: number } | { rule: "limit", months: { month: string, pesosCents: number }[] })[]}
 */
export function warningsOf(purchase, { rules, payments, dates }) {
  const { payment, installments, amount, repeats = false } = purchase;
  if (payment.method !== "card" || !amount) return [];
  const { largeCents, limitCents } = rules;
  /** @type {ReturnType<typeof warningsOf>} */
  const warnings = [];

  const isAllowed = (rules.dollars && amount.currency === "USD") || (rules.subscriptions && repeats);
  if (largeCents !== null && !isAllowed && (purchase.pesosCents ?? 0) < largeCents) warnings.push({ rule: "large", pesosCents: largeCents });

  if (limitCents === null || installments < 2 || !payment.cardId || !dates.length) return warnings;
  const own = paymentsOf({ cards: [{ id: payment.cardId, dates }], expenses: [purchase], recurring: [], charges: [], marks: [], until: "", rate: null });
  const months = own.map(({ dueOn, pesosCents }) => {
    const month = (dueOn ?? "").slice(0, 7);
    return { month, pesosCents: installmentsDue(payments, month, purchase.id) + pesosCents };
  });
  const over = months.filter((one) => one.pesosCents > limitCents);
  return over.length ? [...warnings, { rule: "limit", months: over }] : warnings;
}
