// What the phone knows: a copy of what the server last said, and the expenses not sent yet (LOAD-07). The screens read
// `data`; only this file changes it.

import { debtFrom, partsHere } from "./rules/debts.js";
import { missingOf, pesosOf } from "./rules/expense.js";
import { lastDay, plusExpenses } from "./rules/month.js";
import { api, read } from "./lib/api.js";
import { monthsBetween, today } from "./lib/format.js";

const DATA_KEY = "guita.data";
const OUTBOX_KEY = "guita.outbox";

/**
 * The expenses not sent yet, as the API takes them. `error` is why the server refused one. `tried` says that it may have
 * arrived without an answer: from then on it is sent as it was, and what he changed later goes after it, in `then`.
 */
let outbox = readLocal(OUTBOX_KEY, []);

export const data = {
  categories: [],
  cards: [],
  /** Without the ambiguous ones, as the rules want it. */
  learned: { phrases: {}, words: {} },
  learnedUntil: null,
  /** The calendar months whose expenses are on the phone: the current one, and the ones since he was paid. */
  months: [],
  expenses: [],
  toComplete: [],
  /** His months, from newest to oldest, and the one that is open with its numbers. */
  budgets: [],
  budget: null,
  /** What he has to pay and what he paid (docs/specs/credit.md), and his card rules. */
  payments: [],
  recurring: [],
  /** The ones he lends to, owes or splits with; what he recorded that is owed, and everything that is, with what is left. */
  people: [],
  debts: [],
  owed: [],
  rules: null,
  /** The last full download, or null (DWN-03). */
  lastDownload: null,
  dollar: { rate: null, outdated: true },
  ...readLocal(DATA_KEY, {}),
};

// ---------- the device (best effort: it can be unavailable or cleared) ----------

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function setOutbox(items) {
  outbox = items;
  return writeLocal(OUTBOX_KEY, outbox);
}

// ---------- reading ----------

export const categoryOf = (id) => data.categories.find((category) => category.id === id);
export const cardOf = (id) => data.cards.find((card) => card.id === id);
export const personOf = (id) => data.people.find((person) => person.id === id);

/** What the rules need to read a phrase. */
export const context = () => ({
  today: today(),
  categories: data.categories.filter((category) => !category.archivedAt),
  cards: data.cards.filter((card) => !card.archivedAt),
  learned: data.learned,
  dollar: data.dollar.rate,
  people: data.people.map(({ id, name }) => {
    const open = data.owed.filter(({ personId, from, leftCents }) => personId === id && from !== "card" && leftCents > 0);
    const his = open.find(({ side }) => side === "his");
    return { name, isOwed: !!his, categoryId: his?.categoryId ?? null, owesHim: open.some(({ side }) => side === "theirs") };
  }),
});

/** With where each part of it counts (EXP-05). */
const counted = (expense) => ({ ...expense, parts: partsHere(expense, data.categories.find(({ role }) => role === "debt")?.id ?? null) });

/** The ones on the phone, with `unsent`, as if they were already saved. */
const waiting = () =>
  outbox
    .map((item) => ({ ...item, ...item.then }))
    .filter((item) => !item.discarded)
    .map((item) => counted({ ...item, pesosCents: pesosOf(item), version: 0, discardedAt: null, unsent: true }))
    .reverse();

/** What he owes is not an expense: it does not count until he pays it (DEBT-04). */
const waitingToCount = () => waiting().filter((item) => !debtFrom(item));

/** Those first, and then the saved ones. */
function all(saved, unsent = waitingToCount()) {
  const ids = new Set(outbox.map(({ id }) => id));
  return [...unsent, ...saved.filter(({ id }) => !ids.has(id)).map(counted)];
}

const isComplete = (expense) => missingOf(expense).length === 0;
export const expensesToComplete = () => all(data.toComplete, waiting()).filter((expense) => !isComplete(expense));
export const expensesOfToday = () => all(data.expenses).filter((expense) => expense.date === today() && isComplete(expense));
export const findExpense = (id) => all([...data.toComplete, ...data.expenses], waiting()).find((expense) => expense.id === id);

/** The ones from one day to another, or until now, of the answer of the server or of the phone; null if it does not have them. */
export function expensesBetween({ from, to }, answer = null) {
  if (!answer && !monthsBetween(from, to ?? today()).every((month) => data.months.includes(month))) return null;
  return all(answer ?? data.expenses).filter(({ date }) => date >= from && (!to || date <= to)).sort(newestFirst);
}

// ---------- with the server ----------

let running = Promise.resolve();
/** One thing at a time with the server, so that an expense is never sent twice nor undone while it is being sent. */
function inTurn(task) {
  const result = running.then(task);
  running = result.catch(() => {});
  return result;
}

/** The expenses of the calendar months that go from one day to another, or until now. */
export const readExpenses = ({ from, to }) => inTurn(() => expensesOf(monthsBetween(from, to ?? today())));
const expensesOf = async (months) => (await Promise.all(months.map((month) => read(`/api/expenses?month=${month}`)))).flat();

// ---------- his months ----------

/** The one that is open: the last one he started. */
export const openMonth = () => data.budgets.find(({ confirmedAt }) => confirmedAt);
/** The ones he started, from newest to oldest. */
export const startedMonths = () => data.budgets.filter(({ confirmedAt }) => confirmedAt);
export const draftMonth = () => data.budgets.find(({ confirmedAt }) => !confirmedAt);

/** His months, the numbers of the open one, and the expenses since it started or since the 1st, whichever is before. */
async function bringMonth(budgets) {
  const open = budgets.find(({ confirmedAt }) => confirmedAt);
  const months = monthsBetween(open?.startedOn ?? today(), today());
  const [budget, expenses] = await Promise.all([open ? read(`/api/budgets/${open.id}`) : null, expensesOf(months)]);
  Object.assign(data, { budgets, budget, months, expenses: expenses.sort(newestFirst) });
}

/** The days of one of his months, to know which payments count in it: the open one ends the day before he is likely to be paid. */
export const spanOf = ({ startedOn, endsOn }) => ({ from: startedOn, to: endsOn ?? lastDay(startedOn, today()), months: startedMonths() });

/** The open month, with what was not sent yet already counted (BUD-06, LOAD-07); null if there is none. */
export function openBudget() {
  return withExpenses(waitingToCount());
}
function withExpenses(expenses) {
  const { budget, categories } = data;
  const mine = budget ? expenses.filter(({ date, discardedAt }) => date >= budget.startedOn && !discardedAt) : [];
  return mine.length ? { ...budget, lines: plusExpenses(budget.lines, mine, categories) } : budget;
}

/** The numbers again, after something they come from changed. If they do not arrive, they come the next time. */
async function refreshNumbers() {
  const { people, debts, items } = { ...data, items: data.owed };
  const [budget, payments, known, owed] = await Promise.all([
    data.budget && read(`/api/budgets/${data.budget.id}`).catch(() => data.budget),
    read("/api/payments").catch(() => data.payments),
    read("/api/people").catch(() => people),
    read("/api/debts").catch(() => ({ debts, items })),
  ]);
  Object.assign(data, { budget, payments, people: known, debts: owed.debts, owed: owed.items });
  writeLocal(DATA_KEY, data);
}

export const readBudgets = () =>
  inTurn(async () => {
    await bringMonth(await read("/api/budgets"));
    writeLocal(DATA_KEY, data);
  });

/** A month that is not on the phone: its numbers and its expenses. */
export const readPast = ({ id, startedOn, endsOn }) =>
  inTurn(async () => {
    const [budget, expenses] = await Promise.all([read(`/api/budgets/${id}`), expensesOf(monthsBetween(startedOn, endsOn))]);
    return { budget, expenses };
  });

export const readBudget = (id) => inTurn(() => read(`/api/budgets/${id}`));

/**
 * Any change to a month: every one answers with the month and its new numbers.
 * @returns {Promise<{ ok: boolean, current: any }>} `current` is how it is now, also if it changed somewhere else
 */
export const changeBudget = (method, path, body) =>
  inTurn(async () => {
    const { status, data: answer } = await api(method, path, body);
    if (![200, 201, 409].includes(status)) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    const current = status === 409 ? answer.current : answer;
    if (current.id === data.budget?.id) {
      data.budget = current;
      writeLocal(DATA_KEY, data);
    }
    return { ok: status !== 409, current };
  });

export const readDiscarded = () => inTurn(() => read("/api/expenses?state=discarded"));

/** Everything learned, with its ids: on the phone there is only what the rules need. */
export const readLearned = () => inTurn(() => read("/api/learned"));

export const noteDownload = () =>
  inTurn(async () => {
    data.lastDownload = (await read("/api/downloads")).last;
    writeLocal(DATA_KEY, data);
  });

/** Sends what is waiting and brings everything up to date. */
export const refresh = () =>
  inTurn(async () => {
    await sendWaiting();
    const since = data.learnedUntil ? `?since=${encodeURIComponent(data.learnedUntil)}` : "";
    const [categories, cards, learned, budgets, toComplete, dollar, downloads, payments, recurring, rules, people, owed] = await Promise.all(
      ["categories", "cards", `learned${since}`, "budgets", "expenses?state=to_complete", "dollar", "downloads", "payments", "recurring", "card-rules", "people", "debts"].map((path) => read(`/api/${path}`)),
    );
    Object.assign(data, { categories, cards, toComplete, dollar, payments, recurring, rules, people, debts: owed.debts, owed: owed.items, lastDownload: downloads.last });
    learn(learned);
    await bringMonth(budgets);
    writeLocal(DATA_KEY, data);
  });

export const send = () =>
  inTurn(async () => {
    if (await sendWaiting()) {
      learn(await read(`/api/learned${data.learnedUntil ? `?since=${encodeURIComponent(data.learnedUntil)}` : ""}`));
      await refreshNumbers();
    }
  });

/** @returns how many arrived */
async function sendWaiting() {
  let sent = 0;
  for (const item of outbox.filter(({ error }) => !error)) {
    replace({ ...item, tried: true });
    const owed = debtFrom(item);
    const { person, dueOn, ...expense } = item;
    const list = owed ? "debts" : "expenses";
    let { status, data: answer } = await api("POST", `/api/${list}`, owed ? { id: item.id, ...owed } : expense);
    if (item.then && (status === 200 || status === 201)) {
      const changes = owed ? { ...debtFrom({ ...item, ...item.then }), discarded: item.then.discarded } : item.then;
      ({ status, data: answer } = await api("PATCH", `/api/${list}/${item.id}`, { version: answer.version, ...changes }));
      if (status === 409) [status, answer] = [200, answer.current]; // changed on another device: that one counts
    }
    if (status === 200 || status === 201) {
      // Until the numbers of the server arrive, it is counted here: he may be looking at them.
      if (!owed) {
        data.budget = withExpenses([counted(answer)]);
        keep(answer);
      }
      setOutbox(outbox.filter(({ id }) => id !== item.id));
      sent++;
    } else if (status >= 400 && status < 500) {
      // It stays on the phone: an expense is never lost, and he can correct it.
      replace({ ...item, tried: false, error: answer?.error ?? String(status) });
    } else {
      throw new Error(`The server could not save: ${status}`);
    }
  }
  return sent;
}

const replace = (item) => setOutbox(outbox.map((other) => (other.id === item.id ? item : other)));

/** An expense as the server has it now, in the lists where it belongs. */
function keep(expense) {
  const without = (list) => list.filter(({ id }) => id !== expense.id);
  const isIn = !expense.discardedAt;
  data.expenses = [...(isIn && data.months.includes(expense.date.slice(0, 7)) ? [expense] : []), ...without(data.expenses)].sort(newestFirst);
  data.toComplete = [...(isIn && !isComplete(expense) ? [expense] : []), ...without(data.toComplete)].sort(newestFirst);
  writeLocal(DATA_KEY, data);
}

const newestFirst = (a, b) => (a.date === b.date ? (a.loadedAt < b.loadedAt ? 1 : -1) : a.date < b.date ? 1 : -1);

function learn(rows) {
  for (const { kind, text, categoryId, ambiguous, forgotten, updatedAt } of rows) {
    const table = kind === "phrase" ? data.learned.phrases : data.learned.words;
    if (ambiguous || forgotten) delete table[text];
    else table[text] = categoryId;
    if (!data.learnedUntil || updatedAt > data.learnedUntil) data.learnedUntil = updatedAt;
  }
}

// ---------- his changes ----------

/** Keeps a new expense on the phone, to be sent with `send`. False if the phone could not keep it. */
export function add(body) {
  const item = { id: crypto.randomUUID(), ...body, loadedAt: new Date().toISOString() };
  return { id: item.id, kept: setOutbox([...outbox, item]) };
}

/**
 * Changes an expense, sent or not. `current` is how it is now if it changed somewhere else (MOV-04).
 * @returns {Promise<{ ok: boolean, current?: any }>}
 */
export const change = (id, version, body) =>
  inTurn(async () => {
    const waiting = outbox.find((item) => item.id === id);
    if (waiting) {
      const { error, ...item } = waiting;
      if (item.tried) replace({ ...item, then: { ...item.then, ...body } });
      else if (body.discarded) setOutbox(outbox.filter((other) => other.id !== id));
      else replace({ ...item, ...body });
      return { ok: true };
    }
    // Sent while he was looking at it as "sin enviar": its first version is the one he saw.
    const { status, data: answer } = await api("PATCH", `/api/expenses/${id}`, { version: version || 1, ...body });
    if (status === 200) {
      keep(answer);
      await refreshNumbers();
      return { ok: true, current: answer };
    }
    if (status === 409) {
      keep(answer.current);
      return { ok: false, current: answer.current };
    }
    throw new Error(answer?.error ?? `The server could not save: ${status}`);
  });

/**
 * Adds or changes a category, a card or a recurring expense. `current` is how it is now or, if something was taken, the one that has it.
 * @param {"categories" | "cards" | "recurring"} list
 * @returns {Promise<{ ok: boolean, current: any }>}
 */
export const saveItem = (list, item, body) =>
  inTurn(async () => {
    const saved = await write(list, item, body);
    await bring(list);
    if (list === "recurring" || body.dates) await refreshNumbers(); // its purchases take their place (CRED-11)
    return saved;
  });

/** @returns {Promise<boolean>} false if they changed somewhere else: those are the ones that stay */
export const saveRules = (changes) =>
  inTurn(async () => {
    const { status, data: answer } = await api("PATCH", "/api/card-rules", { version: data.rules.version, ...changes });
    if (status !== 200 && status !== 409) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    data.rules = status === 409 ? answer.current : answer;
    writeLocal(DATA_KEY, data);
    return status === 200;
  });

/**
 * Marks a payment as made, or corrects or undoes it (CRED-08).
 * @returns {Promise<{ ok: boolean, current: any }>}
 */
export const savePayment = (method, path, body) =>
  inTurn(async () => {
    const { status, data: answer } = await api(method, path, body);
    if (![200, 201, 409].includes(status)) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    await refreshNumbers();
    return { ok: status !== 409, current: status === 409 ? answer.current : answer };
  });

/** An expense that is saved only with the server, because its screen shows what it changes there. @returns {Promise<any>} */
export const addNow = (body) =>
  inTurn(async () => {
    const { status, data: answer } = await api("POST", "/api/expenses", { id: crypto.randomUUID(), ...body, loadedAt: new Date().toISOString() });
    if (status !== 201 && status !== 200) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    keep(answer);
    await refreshNumbers();
    return answer;
  });

/** What was waiting to be completed is a debt: it passes there, and the expense, which never counted, goes (DEBT-04). */
export const passToDebts = ({ id, version }, debt) =>
  inTurn(async () => {
    const { status, data: answer } = await api("POST", "/api/debts", { id, ...debt });
    if (![200, 201, 409].includes(status)) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    const gone = await api("PATCH", `/api/expenses/${id}`, { version, discarded: true });
    if (gone.status === 200 || gone.status === 409) keep(gone.data.current ?? gone.data);
    await refreshNumbers();
  });

/** Takes out a debt he has just loaded, sent or not. */
export async function undoDebt(id) {
  if (outbox.some((item) => item.id === id)) return change(id, 1, { discarded: true });
  return saveDebt({ id, version: 1 }, { discarded: true });
}

/** Records or changes what is owed without money having moved (DEBT-04, DEBT-08). @returns {Promise<{ ok: boolean, current: any }>} */
export const saveDebt = (debt, body) =>
  inTurn(async () => {
    const saved = await write("debts", debt, body);
    await refreshNumbers();
    return saved;
  });

/** Corrects a name, also where it says whose a card is. @returns {Promise<{ ok: boolean, current: any }>} */
export const renamePerson = (person, name) =>
  inTurn(async () => {
    const saved = await write("people", person, { name });
    await Promise.all([bring("people"), bring("cards")]);
    return saved;
  });

/** The taxes and charges of a statement (CRED-06). */
export const setCharges = (cardId, month, cents) =>
  inTurn(async () => {
    const { status, data: answer } = await api("PUT", `/api/cards/${cardId}/charges/${month}`, { cents });
    if (status !== 200) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    await refreshNumbers();
  });

/** Several categories at once, `{ item, body }` each: first the ones that are not inside another one. */
export const saveAll = (steps) =>
  inTurn(async () => {
    const isInside = ({ body }) => !!body.parentId;
    await Promise.all(steps.filter((step) => !isInside(step)).map(({ item, body }) => write("categories", item, body)));
    await Promise.all(steps.filter(isInside).map(({ item, body }) => write("categories", item, body)));
    await bring("categories");
  });

async function write(list, item, body) {
  const { status, data: answer } = item
    ? await api("PATCH", `/api/${list}/${item.id}`, { version: item.version, ...body })
    : await api("POST", `/api/${list}`, { id: crypto.randomUUID(), ...body });
  if (![200, 201, 409].includes(status)) throw new Error(answer?.error ?? `The server could not save: ${status}`);
  return { ok: status !== 409, current: status === 409 ? answer.current : answer };
}

/** The whole list again: a change can reach others, such as the sub-categories of an archived one. */
async function bring(list) {
  data[list] = await read(`/api/${list}`);
  writeLocal(DATA_KEY, data);
}

export const forget = (id) =>
  inTurn(async () => {
    const { status, data: answer } = await api("PATCH", `/api/learned/${id}`, { forgotten: true });
    if (status !== 200) throw new Error(answer?.error ?? `The server could not save: ${status}`);
    learn([answer]);
    writeLocal(DATA_KEY, data);
  });
