// Cargar: a phrase becomes an expense (LOAD-01 to LOAD-09). The same facts are used to complete or change one that was
// already saved (LOAD-05, MOV-01).

import { tree } from "../rules/categories.js";
import { addMonths, paymentsIn, paymentsOf, warningsOf } from "../rules/credit.js";
import { debtFrom, partsHere } from "../rules/debts.js";
import { debtKindOf, valuesOf, withAmount } from "../rules/draft.js";
import { groupPaceOf, nameMonth } from "../rules/month.js";
import { readFigures } from "../rules/phrase.js";
import { capital, dayName, figures, money, monthName, shortDay, today } from "../lib/format.js";
import { html, put } from "../lib/html.js";
import * as store from "../store.js";
import { attempt, closeSheet, hideToast, loadScreen, notice, openSheet, render, show, toast } from "../shell.js";
import * as downloads from "./downloads.js";
import { bar, named, orNothing, paidWith, PAYMENTS, row, toPay, unsent } from "./pieces.js";
import { monthOf } from "./recurring.js";
import * as split from "./split.js";

const EXAMPLES = ["14 mil, pollo con papas, amigos", "zapatillas 3 cuotas de 20 mil", "60 mil cena a medias con Juan", "20 dólares, curso online", "Ayer 9500 taxi, efectivo"];
/** Where the category came from, when he did not say it (PHR-09). */
const FROM = { learned: "aprendida", keyword: "por palabra clave" };
export const BANKS = { bancor: "Bancor", ciudad: "Ciudad" };

export const key = "load";

/**
 * `expense` is the saved one being changed, and `from` the screen where he touched it; `undone`, the one he undid, to save
 * the corrected phrase on it.
 */
const empty = () => ({ text: "", changes: {}, expense: null, from: null, undone: null });
let draft = empty();

const values = () => valuesOf(draft, store.context());
const isEmpty = () => !draft.expense && !draft.text.trim();

export const title = () => (draft.expense ? (values().missing.length ? "Completar" : "Cambiar gasto") : "Cargar");

export function view() {
  const { expense } = draft;
  const waiting = store.expensesToComplete();
  return html`<div class="hero">
      ${expense
        ? html`<p class="said">${expense.phrase ? `“${expense.phrase}”` : expense.detail || "Sin detalle"}</p>`
        : html`<textarea id="phrase" maxlength="500" aria-label="Gasto" placeholder="14 mil, pollo con papas, amigos">${draft.text}</textarea>`}
    </div>
    <div id="understood">${isEmpty() ? "" : understood()}</div>
    <div id="rest" ${isEmpty() ? "" : "hidden"}>
      ${downloads.reminder()}
      <p class="meta">Tocá el micrófono del teclado y decilo. O probá con una de estas:</p>
      <div class="row">${EXAMPLES.map((text) => html`<button class="btn example" data-act="example">${text}</button>`)}</div>
      ${waiting.length > 0 && html`<h2 class="sec">A completar</h2><ul class="list" id="to-complete">${waiting.map(rowToComplete)}</ul>`}
      <h2 class="sec">Hoy</h2>
      <ul class="list" id="today">${orNothing(store.expensesOfToday().map(row), "Todavía no cargaste nada.")}</ul>
    </div>`;
}

const MISSING = { amount: "el monto", detail: "el detalle", category: "la categoría", card: "con qué tarjeta", rate: "la cotización", debt: "a quién le debés" };
const listed = (texts) => texts.join(", ").replace(/, ([^,]*)$/, " y $1");

function rowToComplete(expense) {
  const { missing } = valuesOf({ text: "", changes: {}, expense }, store.context());
  return html`<li><button class="item" data-act="change" data-id="${expense.id}">
    <span>“${expense.phrase || expense.detail}”<span class="meta">${capital(dayName(expense.date, today()))} · ${
      expense.unsent && debtFrom(expense) ? "va a Deudas" : `falta ${listed(missing.map((one) => MISSING[one]))}`
    }${unsent(expense)}</span></span>
    <span class="btn link">Completar</span>
  </button></li>`;
}

/** What was understood, each datum with its button to correct it (LOAD-01, LOAD-02). */
function understood() {
  const { kind, amount, rate, pesosCents, detail, categoryId, categoryFrom, date, payment, installments, missing, shares, owed } = values();
  const debtKind = debtKindOf({ amount, shares });
  const currency = amount?.currency ?? draft.changes.currency ?? "ARS";
  const fact = (key, label, value, ask) =>
    html`<button class="fact ${ask && "ask"}" data-act="edit" data-key="${key}"><small>${label}</small><b>${value}</b></button>`;
  return html`<div class="amount">
      <button class="big ${!amount && "pill warn"}" data-act="edit" data-key="cents" aria-label="Cambiar el monto">${amount ? money(amount.cents, currency) : "¿Cuánto fue?"}</button>
      <div class="switch" role="group" aria-label="Moneda">
        ${[["ARS", "$", "Pesos"], ["USD", "US$", "Dólares"]].map(
          ([key, sign, name]) => html`<button data-act="currency" data-key="${key}" aria-pressed="${key === currency}" aria-label="${name}">${sign}</button>`,
        )}
      </div>
    </div>
    ${pesosCents !== null && currency === "USD" && html`<p class="meta">Son ${money(pesosCents)} en pesos.</p>`}
    <div class="facts">
      ${currency === "USD" && amount && !owed && fact("rate", "Cotización", rate ? rateText(rate) : "¿A cuánto está?", !rate)}
      ${fact("detail", "Detalle", detail ?? "¿Qué fue?", !detail)}
      ${kind === "owed" && fact("creditor", "Le debés a", owed?.person ?? "¿A quién?", !owed)}
      ${debtKind ? fact("person", DEBTS[debtKind].label, split.nameOf(shares[0])) : fact("categoryId", "Categoría", categoryId ? html`${named(store.categoryOf(categoryId))}${FROM[categoryFrom] && html` <span class="meta">${FROM[categoryFrom]}</span>`}` : "Elegí una", !categoryId)}
      ${fact("date", "Fecha", capital(dayName(date, today())))}
      ${owed && fact("dueOn", "¿Hasta cuándo?", owed.dueOn ? shortDay(owed.dueOn) : "Sin fecha")}
      ${!owed && fact("payment", "Forma de pago", payment.method === "card" && !payment.cardId ? "¿Con qué tarjeta?" : paidWith(payment), missing.includes("card"))}
      ${!owed && payment.method === "card" && fact("installments", "Cuotas", installments === 1 ? "1 pago" : `${installments}${amount ? ` de ${money(Math.round(amount.cents / installments), currency)}` : ""}`)}
      ${!debtKind && amount?.cents > 0 && kind !== "owed" && fact("shares", "Te deben una parte", shares.length ? split.listOf(shares, currency) : "Nadie", isTooMuch({ amount, shares }))}
    </div>
    ${canRepeat(values()) && html`<label class="check"><input type="checkbox" id="repeats" ${draft.changes.repeats && "checked"} /><span>Se repite cada mes<span class="meta">Desde el mes que viene se agrega solo, hasta que lo des de baja.</span></span></label>`}
    ${kind !== "owed" && (!draft.expense || payment.method === "card") && effect({ categoryId, pesosCents, payment, date, amount, installments, shares })}
    ${owed && html`<div class="note"><p>Queda en Deudas${owed.dueOn && " y en Vence"}. Cuenta en ${store.categoryOf(categoryId)?.name} el día que se lo pagues.</p></div>`}
    <div class="row">
      <button class="btn primary grow" data-act="save">${missing.length ? "Guardar a completar" : "Guardar"}</button>
      <button class="btn" data-act="cancel">Cancelar</button>
    </div>
    ${draft.expense && html`<button class="btn link discard" data-act="discard">Descartar este gasto</button>`}`;
}

/** Something complete, that he did not buy in instalments (CRED-16). */
const canRepeat = ({ kind, missing, installments, amount, shares }) => !draft.expense && !shares.length && kind === "expense" && !missing.length && installments === 1 && amount.cents > 0;

/** The same expense every month from the next one on: this one is already loaded. */
const repeated = ({ detail, categoryId, payment, amount, date }) => ({
  ...{ detail, categoryId, payment, currency: amount.currency, cents: amount.cents },
  day: payment.method === "card" ? null : Number(date.slice(8)),
  fromMonth: addMonths(monthOf(payment, date), 1),
});

/** What each movement with somebody does (DEBT-01 to DEBT-04). */
const DEBTS = {
  lent: { label: "Le prestaste a", does: () => "Suma en Deuda, y queda anotado en Deudas que te lo debe." },
  returned: { label: "Te devolvió", does: () => "Baja lo que llevás en Deuda y lo que te debe. No es un ingreso." },
  borrowed: { label: "Te prestó", does: () => "Baja lo que llevás en Deuda, y queda anotado en Deudas que se lo debés." },
  paid: { label: "Le pagaste a", does: ({ name }) => `Suma en ${name} y baja lo que le debés.` },
};
/** What people owe him of this expense is more than all of it. */
const isTooMuch = ({ amount, shares }) => !!amount && Math.abs(shares.reduce((sum, { cents }) => sum + cents, 0)) > Math.abs(amount.cents);

/** With whom it is, and how he goes in that category of the month that is open, with his part of this expense already in (BUD-06). */
function effect(expense) {
  const { categoryId, payment, date, pesosCents, shares, amount } = expense;
  const debtKind = debtKindOf(expense);
  const { owesNothing } = values();
  const withWhom = debtKind
    ? DEBTS[debtKind].does(store.categoryOf(categoryId))
    : owesNothing
      ? `No tenés anotado en Deudas que ${owesNothing} te deba algo: solo baja lo que llevás en Deuda.`
      : shares.length > 0 && !isTooMuch(expense) && `Lo tuyo son ${money(amount.cents - shares.reduce((sum, { cents }) => sum + cents, 0), amount.currency)}. Lo demás va a Deuda hasta que te lo devuelvan.`;
  const note = withWhom && html`<div class="note"><p>${withWhom}</p></div>`;
  if (payment.method === "card") return html`${note}${payment.cardId && withCard(expense)}`;
  const budget = store.openBudget();
  if (debtKind || !budget || !categoryId || date < budget.startedOn) return note;
  return html`${note}<div id="effect" class="effect">${inCategory(budget, categoryId, { spent: ownOf(expense) }, pesosCents === null)}</div>`;
}

/** In pesos, what counts in the category he chose (EXP-05). */
const ownOf = (expense) => partsHere(expense, null).find(({ categoryId }) => categoryId === expense.categoryId)?.pesosCents ?? 0;

/** `more` is what this expense adds, spent or to be paid this month. */
function inCategory(budget, categoryId, more, isUnknown = false) {
  const category = store.categoryOf(categoryId);
  const line = budget.lines.flatMap((group) => (group.inside.length ? group.inside : [group])).find((one) => one.categoryId === categoryId);
  const plan = line?.adjusted ?? null;
  const spent = (line?.spent ?? 0) + (more.spent ?? 0);
  const committed = (line?.committed ?? 0) + (more.committed ?? 0);
  const said = `${isUnknown ? "Vas" : "Con esto vas"} ${money(spent)}`;
  if (plan === null) return html`<b>${named(category)}</b><p class="meta">No estimaste nada este mes. ${said}${toPay(committed)}.</p>`;
  const all = { inside: [], categoryId, adjusted: plan, spent, committed, fixed: line.fixed };
  const { expected, fast } = groupPaceOf(all, { startedOn: budget.startedOn, today: today(), categories: store.data.categories });
  const left = plan - spent - committed;
  return html`<div class="between"><b>${named(category)}</b>${left < 0 ? html`<b class="pill bad num">Te pasás por ${money(-left)}</b>` : html`<span class="num">Quedan <b>${money(left)}</b></span>`}</div>
    ${bar({ color: category.color, spent, committed, plan, at: expected })}
    <p class="meta">${said} de ${money(plan)}${toPay(committed)}.${expected !== null && ` Para hoy deberías ir por ${money(Math.round(expected / 100) * 100)}${committed > 0 ? ", contando lo que falta pagar" : ""}.`}${fast && left >= 0 && html` <b class="pill warn">Vas rápido.</b>`}</p>`;
}

/** When he pays a card purchase, what it takes from this month if it is already in, and what goes against his rules. */
function withCard(expense) {
  const { categoryId, payment, date, amount, pesosCents, installments } = expense;
  const card = store.cardOf(payment.cardId);
  const purchase = { id: draft.expense?.id ?? "", detail: null, categoryId, date, amount, pesosCents, payment, installments, repeats: !!draft.changes.repeats, fromMonth: draft.expense?.fromMonth ?? null };
  const warnings = store.data.rules ? warningsOf(purchase, { rules: store.data.rules, payments: store.data.payments, dates: card.dates }).map(warning) : [];
  if (!card.dates.length) {
    return html`<div id="effect" class="effect"><p><b class="pill warn">No cuenta todavía: falta cuándo cierra y cuándo vence ${card.name}.</b> Ponelo en Más, Tarjetas y reglas.</p>${warnings}</div>`;
  }
  if (!amount) return "";
  const own = paymentsOf({ cards: [card], expenses: [purchase], recurring: [], charges: [], marks: [], until: "", rate: null });
  const budget = !draft.expense && store.openBudget();
  const due = budget ? paymentsIn(own, store.spanOf(budget)).reduce((sum, one) => sum + one.pesosCents, 0) : 0;
  const committed = pesosCents ? Math.round((due * ownOf(expense)) / pesosCents) : 0;
  const day = shortDay(own[0].dueOn);
  return html`<div id="effect" class="effect">${warnings}
    ${committed > 0 && categoryId && inCategory(budget, categoryId, { committed })}
    <p class="meta">${installments > 1 ? `Son ${installments} cuotas de ${money(own.at(-1).cents, amount.currency)}. La primera vence el ${day}.` : `La pagás el ${day}.`}${!due && budget && ` No toca el presupuesto de ${monthName(nameMonth(budget.startedOn))}.`}</p>
  </div>`;
}

/** It warns, it does not stop him (CRED-07). */
const warning = (one) => html`<p class="note warn">${againstRule(one)}</p>`;

/** What goes against his rules, in words; `one` comes from `warningsOf`. */
export function againstRule(one) {
  if (one.rule === "large") {
    const { dollars, subscriptions } = store.data.rules;
    const allowed = [`compras desde ${money(one.pesosCents)}`, dollars && "en dólares", subscriptions && "suscripciones"].filter(Boolean);
    return `Va contra tu regla: con tarjeta, solo ${allowed.join(", ").replace(/, ([^,]*)$/, " o $1")}.`;
  }
  const amounts = [...new Set(one.months.map(({ pesosCents }) => pesosCents))];
  const parts = amounts.map((cents, i) => `${money(cents)}${i ? "" : " de cuotas"} en ${listed(one.months.filter(({ pesosCents }) => pesosCents === cents).map(({ month }) => monthName(month)))}`);
  return `Con esta compra vas a pagar ${parts.join("; ")}. Tu tope es ${money(store.data.rules.limitCents)}.`;
}

/** Which rate, from which bank and which day (USD-02), and whether it is not today's (USD-03). */
function rateText({ cents, source, day }) {
  if (source === "manual") return `${money(cents)}, a mano`;
  const isOld = !draft.expense && store.data.dollar.outdated;
  return html`${money(cents)}<span class="meta">${BANKS[source]}, ${dayName(day, today())}${isOld && html`. <b class="pill warn">No pude traer la de hoy</b>`}</span>`;
}

// ---------- what he touches ----------

/** The parts he entered by hand follow the amount, and go if there is none left. */
function keepingShares(change) {
  const before = values().amount;
  change();
  const { shares } = draft.changes;
  if (!shares) return;
  const after = values().amount;
  if (before && after) draft.changes.shares = withAmount(shares, before.cents, after.cents);
  else delete draft.changes.shares;
}

export function onInput(target) {
  if (split.onInput(target)) return;
  if (target.id !== "phrase") return;
  hideToast();
  // The amount is read again; the rest of his corrections stay (LOAD-02).
  keepingShares(() => {
    draft.text = target.value;
    delete draft.changes.cents;
  });
  if (isEmpty()) draft.changes = {};
  put(document.querySelector("#understood"), isEmpty() ? "" : understood());
  document.querySelector("#rest").hidden = !isEmpty();
}

export function onChange(target) {
  if (target.id !== "repeats") return;
  draft.changes.repeats = target.checked;
  target.blur();
  render({ keepScroll: true });
}

/** Opens a saved expense to complete or change it, and then goes back to `from`. */
export function open(expense, from = null) {
  draft = { ...empty(), expense, from };
  show(self);
}

/** Leaves the field empty for the next one. */
function leave() {
  const { from } = draft;
  draft = empty();
  show(from ?? self);
}

const correct = (changes) => {
  if (changes.shares) Object.assign(draft.changes, changes);
  else keepingShares(() => Object.assign(draft.changes, changes));
  closeSheet();
  render({ keepScroll: true });
};

/** This screen, to show it from here. */
const self = { key, title, view, onInput, onChange, get actions() { return actions; } };

export const actions = {
  example(button) {
    draft = { ...empty(), text: button.textContent };
    render();
  },
  currency: (button) => correct({ currency: button.dataset.key }),
  category: (button) => correct({ categoryId: button.dataset.id }),
  payment: (button) => correct({ payment: button.dataset.method === "card" ? { method: "card", cardId: button.dataset.id } : { method: button.dataset.method } }),
  ...split.actions,
  edit: (button) => EDITORS[button.dataset.key](values()),
  cancel: leave,
  change(button) {
    const expense = store.findExpense(button.dataset.id);
    if (expense) open(expense);
  },
  save,
  discard,
  download: downloads.actions.download,
};

const field = (heading, attributes, value, apply) =>
  openSheet(
    html`<h2>${heading}</h2>
      <input aria-label="${heading}" value="${value}" ${attributes} />
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Listo</button></div>`,
    (text) => {
      const changes = apply(text.trim());
      if (!changes) return "Fijate, eso no lo entiendo.";
      correct(changes);
      return null;
    },
  );
const amountField = html`inputmode="decimal" autocomplete="off"`;

const EDITORS = {
  cents: ({ amount }) =>
    field("Monto", amountField, amount ? figures(Math.abs(amount.cents)) : "", (text) => {
      const cents = readFigures(text);
      return cents && { cents };
    }),
  rate: ({ rate }) =>
    field("Pesos por dólar", amountField, rate ? figures(rate.cents) : "", (text) => {
      const cents = readFigures(text);
      return cents && { rate: { cents, source: "manual", day: today() } };
    }),
  detail: ({ detail }) => field("Detalle", html`maxlength="200" autocomplete="off"`, detail ?? "", (text) => text && { detail: text }),
  date: ({ date }) => field("Fecha", html`type="date" max="${today()}"`, date, (text) => text && text <= today() && { date: text }),
  installments: ({ installments }) =>
    field("Cuotas", html`inputmode="numeric" autocomplete="off"`, installments, (text) => /^[1-9]\d?$/.test(text) && { installments: Number(text) }),
  categoryId: ({ categoryId }) =>
    openSheet(html`<h2>¿En qué categoría va?</h2>
      ${tree(store.data.categories.filter((category) => category.id === categoryId || (!category.archivedAt && category.role !== "card_charges"))).map(
        ({ category, inside }) => html`<div class="row family">${[category, ...inside].map(
          (one) => html`<button type="button" class="btn" data-act="category" data-id="${one.id}" aria-pressed="${one.id === categoryId}">${one === category ? named(one) : one.name}</button>`,
        )}</div>`,
      )}`),
  shares: ({ amount, shares }) => split.open({ amount, shares }, (changed) => correct({ shares: changed })),
  creditor: ({ owed }) => field("¿A quién le debés?", html`maxlength="40" autocomplete="off"`, owed?.person ?? "", (person) => /[\p{L}\p{N}]/u.test(person) && { person }),
  dueOn: ({ owed, date }) => field("¿Hasta cuándo tenés para pagar?", html`type="date" min="${date}"`, owed.dueOn ?? "", (dueOn) => (!dueOn || dueOn >= date) && { dueOn: dueOn || null }),
  person: ({ shares: [one], detail }) =>
    field("¿Con quién?", html`maxlength="40" autocomplete="off"`, split.nameOf(one), (name) => /[\p{L}\p{N}]/u.test(name) && { detail: detail.replace(split.nameOf(one), name), shares: [{ cents: one.cents, settles: one.settles, debtId: null, person: name }] }),
  payment: ({ payment }) =>
    openSheet(html`<h2>¿Cómo lo pagaste?</h2>
      <div class="row">
        ${["account", "cash"].map((method) => html`<button type="button" class="btn" data-act="payment" data-method="${method}" aria-pressed="${payment.method === method}">${PAYMENTS[method]}</button>`)}
        ${store.data.cards
          .filter((card) => !card.archivedAt || card.id === payment.cardId)
          .map((card) => html`<button type="button" class="btn" data-act="payment" data-method="card" data-id="${card.id}" aria-pressed="${payment.cardId === card.id}">${card.name}</button>`)}
      </div>`),
};

// ---------- saving ----------

function bodyOf({ kind, detail, amount, rate, categoryId, date, payment, installments, shares }) {
  return { kind, detail, amount, rate, categoryId, date, payment, installments, shares };
}

async function save() {
  const saving = draft;
  const read = values();
  if (isTooMuch(read)) return EDITORS.shares(read);
  const body = bodyOf(read);
  const owed = debtFrom({ ...read, ...read.owed });
  if (owed) return saveOwed(saving, body, owed);
  const message = read.missing.length ? "Guardado para completar después" : `Guardado en ${store.categoryOf(read.categoryId)?.name}${read.shares.length ? " y en Deudas" : ""}`;

  if (saving.expense || saving.undone) {
    const { id, version } = saving.expense ?? saving.undone;
    const more = saving.expense ? {} : { phrase: saving.text.trim(), discarded: false };
    await attempt(async () => {
      const { ok, current } = await store.change(id, version, { ...body, ...more });
      if (!ok) return changedElsewhere(current);
      finish(message, saving.undone && (() => undo(saving, id)));
      await repeat(saving, read);
    });
    return;
  }

  const { id, kept } = store.add({ phrase: saving.text.trim(), ...body });
  finish(message, () => undo(saving, id));
  if (!kept) notice("El teléfono no tiene lugar para guardar sin conexión. No cierres la app hasta que se envíe.");
  saving.sending = attempt(async () => {
    try {
      await store.send();
    } finally {
      await repeat(saving, read);
    }
  });
  await saving.sending;
  render({ keepScroll: true });
}

/** What he owes goes to the debts, also if it was waiting to be completed (DEBT-04). Without connection, it waits like an expense. */
async function saveOwed(saving, body, { person, dueOn, ...debt }) {
  const message = "Guardado en Deudas";
  const { expense } = saving;
  if (expense) {
    return attempt(async () => {
      if (expense.unsent) await store.change(expense.id, expense.version, { ...body, person, dueOn });
      else await store.passToDebts(expense, { ...debt, person, dueOn });
      finish(message);
    });
  }
  const { id } = store.add({ phrase: saving.text.trim(), ...body, person, dueOn });
  finish(message, () =>
    attempt(async () => {
      await saving.sending;
      await store.undoDebt(id);
      draft = { ...saving, undone: null };
      render();
    }),
  );
  saving.sending = attempt(store.send);
  await saving.sending;
  render({ keepScroll: true });
}

/** If it could not be, he knows: the expense waits on the phone, but this does not. */
async function repeat(saved, read) {
  if (!saved.changes.repeats || !canRepeat(read)) return;
  try {
    saved.recurring = (await store.saveItem("recurring", null, repeated(read))).current;
  } catch {
    toast("El gasto quedó guardado, pero no que se repite. Agregalo en Más, Gastos recurrentes.");
  }
}

function finish(message, onUndo) {
  leave();
  toast(message, onUndo);
}

/** The expense does not stay, and the phrase comes back to be corrected (LOAD-06). */
async function undo(saved, id) {
  await attempt(async () => {
    await saved.sending;
    if (saved.recurring) await store.saveItem("recurring", saved.recurring, { untilMonth: addMonths(saved.recurring.fromMonth, -1) });
    const { current } = await store.change(id, saved.undone ? saved.undone.version + 1 : 1, { discarded: true });
    draft = { ...saved, undone: current ?? null };
    render();
  });
}

async function discard() {
  const { id, version } = draft.expense;
  await attempt(async () => {
    const { ok, current } = await store.change(id, version, { discarded: true });
    if (!ok) return changedElsewhere(current);
    finish("Descartado", current && (() => attempt(async () => {
      await store.change(id, current.version, { discarded: false });
      render({ keepScroll: true });
      await loadScreen();
    })));
  });
}

/** It is not overwritten: he sees how it is now (MOV-04). */
function changedElsewhere(current) {
  if (current.discardedAt) leave();
  else open(current, draft.from);
  notice(current.discardedAt ? "Ese gasto se descartó en otro lado." : "Este gasto cambió en otro lado mientras lo tenías abierto. Así está ahora.");
}
