// What he owes and what others owe him, per person, and in which category each payment counts (docs/specs/debts.md,
// docs/specs/split.md). Pure functions (ADR-0016): what is left is never stored (ADR-0018). Amounts are integer cents.

import { shareOut } from "./credit.js";

/**
 * @typedef {"ARS" | "USD"} Currency
 * @typedef {"theirs" | "his"} Side who owes: that person, or him
 *
 * @typedef {object} Share the part of an expense that is with somebody
 * @property {string} personId
 * @property {number} cents in the currency of the expense and with its sign: negative when the money comes in
 * @property {boolean} settles it pays something that was owed; if not, it is a new debt
 * @property {string | null} debtId the one it pays, if he chose it; if not, the oldest ones
 *
 * @typedef {object} DebtExpense
 * @property {string} id
 * @property {string} date
 * @property {string | null} detail
 * @property {string | null} categoryId
 * @property {{ cents: number, currency: Currency } | null} amount
 * @property {number | null} pesosCents
 * @property {Share[]} shares
 * @property {{ method: "account" | "cash" | "card", cardId?: string | null }} payment
 * @property {number} installments
 *
 * @typedef {object} Debt what is owed without any money having moved (DEBT-04, DEBT-08)
 * @property {string} id
 * @property {string} personId
 * @property {Side} side
 * @property {string | null} detail
 * @property {string | null} categoryId where it will count; null is Deuda
 * @property {{ cents: number, currency: Currency }} amount
 * @property {string} date
 * @property {string | null} dueOn
 *
 * @typedef {object} Item one thing that is owed
 * @property {"expense" | "debt" | "card"} from
 * @property {string} id
 * @property {string} personId
 * @property {Side} side
 * @property {string | null} detail
 * @property {string | null} categoryId
 * @property {Currency} currency
 * @property {string} date
 * @property {string | null} dueOn
 * @property {number} cents
 * @property {number} leftCents
 *
 * @typedef {{ categoryId: string | null, cents: number }} Chunk
 * @typedef {{ categoryId: string | null, cents: number, pesosCents: number }} Part
 */

/** @template {{ date: string }} T @param {T[]} list @returns {T[]} */
const byDate = (list) => [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/**
 * Everything that is owed, oldest first, with how much is left of each one (DEBT-02, DEBT-06); and for each expense, where the
 * part that is with somebody counts: paying what he owed goes to the category of what it was (DEBT-04), the rest to Deuda.
 * @param {{ expenses: DebtExpense[], debts: Debt[] }} data
 * @returns {{ items: Item[], chunks: Map<string, Chunk[]> }} in the chunks, a null category is Deuda
 */
export function debtsOf({ expenses, debts }) {
  const moved = byDate(expenses).flatMap((expense) => expense.shares.map((share) => ({ ...share, expense, currency: expense.amount?.currency ?? "ARS" })));
  /** @type {Map<string, Chunk[]>} */
  const chunks = new Map(expenses.map(({ id }) => [id, []]));

  /** @param {(typeof moved)[number]} share @param {number} cents with its sign @returns {Item} */
  const itemOf = ({ expense, personId, currency }, cents) => ({
    ...{ from: "expense", id: expense.id, personId, side: cents > 0 ? "theirs" : "his", detail: expense.detail, categoryId: null },
    ...{ currency, date: expense.date, dueOn: null, cents: Math.abs(cents), leftCents: Math.abs(cents) },
  });
  const items = byDate([
    ...debts.map(({ id, personId, side, detail, categoryId, amount: { cents, currency }, date, dueOn }) => {
      /** @type {Item} */
      const item = { from: "debt", id, personId, side, detail, categoryId, currency, date, dueOn, cents, leftCents: cents };
      return item;
    }),
    ...moved.filter(({ settles }) => !settles).map((share) => itemOf(share, share.cents)),
  ]);

  for (const share of moved) {
    const { expense, personId, currency, settles, debtId } = share;
    const own = /** @type {Chunk[]} */ (chunks.get(expense.id));
    const sign = Math.sign(share.cents);
    let rest = Math.abs(share.cents);
    if (settles) {
      const side = sign > 0 ? "his" : "theirs";
      const open = items.filter((item) => item.personId === personId && item.currency === currency && item.side === side);
      const chosen = open.filter((item) => item.from === "debt" && item.id === debtId);
      for (const item of [...chosen, ...open]) {
        const cents = Math.min(rest, item.leftCents);
        if (!cents) continue;
        item.leftCents -= cents;
        rest -= cents;
        own.push({ categoryId: side === "his" ? item.categoryId : null, cents: sign * cents });
      }
      // More than what was owed: now it is the other one who owes.
      if (rest) items.push(itemOf(share, sign * rest));
    }
    if (rest) own.push({ categoryId: null, cents: sign * rest });
  }
  return { items: byDate(items), chunks };
}

/**
 * The expenses with the parts they count in: his own one in its category, and the ones with somebody where they belong
 * (EXP-05). One without shares is a single part.
 * @template {DebtExpense} T
 * @param {T[]} expenses @param {Map<string, Chunk[]>} chunks the ones of `debtsOf`, which needs all the expenses with somebody
 * @param {string | null} debtCategoryId the category "Deuda"
 * @returns {(T & { parts: Part[] })[]}
 */
export function withParts(expenses, chunks, debtCategoryId) {
  return expenses.map((expense) => {
    const { id, categoryId, amount, pesosCents } = expense;
    /** @type {Map<string | null, number>} */
    const parts = new Map();
    const shared = chunks.get(id) ?? [];
    const own = (amount?.cents ?? 0) - shared.reduce((sum, { cents }) => sum + cents, 0);
    if (own || !shared.length) parts.set(categoryId, own);
    for (const chunk of shared) {
      const where = chunk.categoryId ?? debtCategoryId;
      parts.set(where, (parts.get(where) ?? 0) + chunk.cents);
    }
    const inPesos = shareOut(pesosCents ?? 0, [...parts.values()]);
    return { ...expense, parts: [...parts].map(([where, cents], index) => ({ categoryId: where, cents, pesosCents: inPesos[index] ?? 0 })) };
  });
}

/**
 * "Le debo 50 mil a Pablo" as the debts take it, or null if it is not one or its amount is missing (DEBT-04).
 * @param {{ kind: string, person?: string, detail: string | null, amount: Debt["amount"] | null, categoryId: string | null, date: string, dueOn?: string | null }} item
 */
export function debtFrom({ kind, person, detail, amount, categoryId, date, dueOn = null }) {
  if (kind !== "owed" || !person || !amount) return null;
  // Without anything else, the detail only says to whom: that is already said.
  return { side: "his", person, detail: detail?.startsWith("Le debo a ") ? null : detail, amount, categoryId, date, dueOn };
}

/**
 * Where an expense counts, for the phone, which does not have every debt: what he pays goes to the category it was saved with.
 * @param {Pick<DebtExpense, "categoryId" | "amount" | "pesosCents"> & { shares?: Pick<Share, "cents" | "settles">[] }} expense
 * @param {string | null} debtCategoryId
 * @returns {Part[]}
 */
export function partsHere({ shares = [], ...expense }, debtCategoryId) {
  const chunks = shares.map(({ cents, settles }) => ({ categoryId: settles && cents > 0 ? expense.categoryId : null, cents }));
  const [one] = withParts([/** @type {any} */ ({ ...expense, id: "" })], new Map([["", chunks]]), debtCategoryId);
  return /** @type {{ parts: Part[] }} */ (one).parts;
}

/**
 * What he owes for what he bought with somebody else's card: what he has not marked as paid (DEBT-07). What repeats has no
 * end, so it is owed once its statement closed.
 * @param {import("./credit.js").Payment[]} payments @param {{ id: string, ownerId: string | null }[]} cards @param {string} today
 * @returns {Item[]}
 */
export function cardDebtsOf(payments, cards, today) {
  /** @type {Map<string, Item>} */
  const items = new Map();
  for (const { cardId, currency, paidOn, closesOn, dueOn, lines } of payments) {
    const personId = cards.find(({ id }) => id === cardId)?.ownerId;
    if (!cardId || !personId || paidOn) continue;
    const cents = lines.filter(({ kind }) => kind !== "recurring" || (closesOn ?? "") <= today).reduce((sum, one) => sum + one.cents, 0);
    if (!cents) continue;
    const key = `${cardId}|${currency}`;
    /** @type {Item} */
    const item = items.get(key) ?? { from: "card", id: cardId, personId, side: "his", detail: null, categoryId: null, currency, date: closesOn ?? today, dueOn, cents: 0, leftCents: 0 };
    items.set(key, { ...item, cents: item.cents + cents, leftCents: item.leftCents + cents });
  }
  return [...items.values()];
}

/** How much is left with each person, on each side and in each currency (DEBT-01). @param {Item[]} items */
export function totalsOf(items) {
  /** @type {Map<string, { personId: string } & Record<Side, Record<Currency, number>>>} */
  const totals = new Map();
  for (const { personId, side, currency, leftCents } of items) {
    if (!leftCents) continue;
    const total = totals.get(personId) ?? { personId, theirs: { ARS: 0, USD: 0 }, his: { ARS: 0, USD: 0 } };
    total[side][currency] += leftCents;
    totals.set(personId, total);
  }
  return [...totals.values()];
}
