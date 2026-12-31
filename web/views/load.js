// Cargar: a phrase becomes an expense (LOAD-01 to LOAD-09). The same facts are used to complete or change one that was
// already saved (LOAD-05, MOV-01).

import { tree } from "../rules/categories.js";
import { valuesOf } from "../rules/draft.js";
import { paceOf } from "../rules/month.js";
import { readFigures } from "../rules/phrase.js";
import { capital, dayName, figures, money, today } from "../lib/format.js";
import { html, put } from "../lib/html.js";
import * as store from "../store.js";
import { attempt, closeSheet, hideToast, loadScreen, notice, openSheet, render, show, toast } from "../shell.js";
import * as downloads from "./downloads.js";
import { bar, named, orNothing, paidWith, PAYMENTS, row, unsent } from "./pieces.js";

const EXAMPLES = ["14 mil, pollo con papas, amigos", "zapatillas 3 cuotas de 20 mil", "20 dólares, curso online", "Ayer 9500 taxi, efectivo"];
/** Where the category came from, when he did not say it (PHR-09). */
const FROM = { learned: "aprendida", keyword: "por palabra clave" };
const BANKS = { bancor: "Bancor", ciudad: "Ciudad" };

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

const MISSING = { amount: "el monto", detail: "el detalle", category: "la categoría", card: "con qué tarjeta", rate: "la cotización", debt: "la entrega de Deudas" };
const listed = (texts) => texts.join(", ").replace(/, ([^,]*)$/, " y $1");

function rowToComplete(expense) {
  const missing = valuesOf({ text: "", changes: {}, expense }, store.context()).missing;
  return html`<li><button class="item" data-act="change" data-id="${expense.id}">
    <span>“${expense.phrase || expense.detail}”<span class="meta">${capital(dayName(expense.date, today()))} · ${
      missing.join() === "debt" ? "espera a la parte de Deudas" : `falta ${listed(missing.map((one) => MISSING[one]))}`
    }${unsent(expense)}</span></span>
    <span class="btn link">Completar</span>
  </button></li>`;
}

/** What was understood, each datum with its button to correct it (LOAD-01, LOAD-02). */
function understood() {
  const { amount, rate, pesosCents, detail, categoryId, categoryFrom, date, payment, installments, missing } = values();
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
      ${currency === "USD" && amount && fact("rate", "Cotización", rate ? rateText(rate) : "¿A cuánto está?", !rate)}
      ${fact("detail", "Detalle", detail ?? "¿Qué fue?", !detail)}
      ${fact("categoryId", "Categoría", categoryId ? html`${named(store.categoryOf(categoryId))}${FROM[categoryFrom] && html` <span class="meta">${FROM[categoryFrom]}</span>`}` : "Elegí una", !categoryId)}
      ${fact("date", "Fecha", capital(dayName(date, today())))}
      ${fact("payment", "Forma de pago", payment.method === "card" && !payment.cardId ? "¿Con qué tarjeta?" : paidWith(payment), missing.includes("card"))}
      ${payment.method === "card" && fact("installments", "Cuotas", installments === 1 ? "1 pago" : `${installments}${amount ? ` de ${money(Math.round(amount.cents / installments), currency)}` : ""}`)}
    </div>
    ${!draft.expense && !missing.includes("debt") && effect({ categoryId, pesosCents, payment, date })}
    ${missing.includes("debt") && html`<div class="note"><p>Queda a completar hasta que esté la parte de Deudas. Todavía no suma en el mes.</p></div>`}
    <div class="row">
      <button class="btn primary grow" data-act="save">${missing.length ? "Guardar a completar" : "Guardar"}</button>
      <button class="btn" data-act="cancel">Cancelar</button>
    </div>
    ${draft.expense && html`<button class="btn link discard" data-act="discard">Descartar este gasto</button>`}`;
}

/** How he goes in that category of the month that is open, with this expense already in (BUD-06). */
function effect({ categoryId, pesosCents, payment, date }) {
  const budget = store.openBudget();
  if (!budget || !categoryId || date < budget.startedOn) return "";
  const name = named(store.categoryOf(categoryId));
  if (payment.method === "card") return html`<div id="effect" class="effect"><b>${name}</b><p class="meta">Con tarjeta, no cuenta todavía en el presupuesto.</p></div>`;
  const line = budget.lines.flatMap((group) => (group.inside.length ? group.inside : [group])).find((one) => one.categoryId === categoryId);
  const plan = line?.adjusted ?? null;
  const spent = (line?.spent ?? 0) + (pesosCents ?? 0);
  const said = `${pesosCents === null ? "Vas" : "Con esto vas"} ${money(spent)}`;
  if (plan === null) return html`<div id="effect" class="effect"><b>${name}</b><p class="meta">No estimaste nada este mes. ${said}.</p></div>`;
  const { expected, fast } = paceOf({ cents: plan, spent, startedOn: budget.startedOn, today: today(), paced: store.categoryOf(categoryId).paced });
  const left = plan - spent;
  return html`<div id="effect" class="effect">
    <div class="between"><b>${name}</b>${left < 0 ? html`<b class="pill bad num">Te pasás por ${money(-left)}</b>` : html`<span class="num">Quedan <b>${money(left)}</b></span>`}</div>
    ${bar({ color: store.categoryOf(categoryId).color, spent, plan, at: expected })}
    <p class="meta">${said} de ${money(plan)}.${expected !== null && ` Para hoy deberías ir por ${money(Math.round(expected / 100) * 100)}.`}${fast && left >= 0 && html` <b class="pill warn">Vas rápido.</b>`}</p>
  </div>`;
}

/** Which rate, from which bank and which day (USD-02), and whether it is not today's (USD-03). */
function rateText({ cents, source, day }) {
  if (source === "manual") return `${money(cents)}, a mano`;
  const isOld = !draft.expense && store.data.dollar.outdated;
  return html`${money(cents)}<span class="meta">${BANKS[source]}, ${dayName(day, today())}${isOld && html`. <b class="pill warn">No pude traer la de hoy</b>`}</span>`;
}

// ---------- what he touches ----------

export function onInput(target) {
  if (target.id !== "phrase") return;
  hideToast();
  draft.text = target.value;
  // The amount is read again; the rest of his corrections stay (LOAD-02).
  delete draft.changes.cents;
  if (isEmpty()) draft.changes = {};
  put(document.querySelector("#understood"), isEmpty() ? "" : understood());
  document.querySelector("#rest").hidden = !isEmpty();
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
  Object.assign(draft.changes, changes);
  closeSheet();
  render({ keepScroll: true });
};

/** This screen, to show it from here. */
const self = { key, title, view, onInput, get actions() { return actions; } };

export const actions = {
  example(button) {
    draft = { ...empty(), text: button.textContent };
    render();
  },
  currency: (button) => correct({ currency: button.dataset.key }),
  category: (button) => correct({ categoryId: button.dataset.id }),
  payment: (button) => correct({ payment: button.dataset.method === "card" ? { method: "card", cardId: button.dataset.id } : { method: button.dataset.method } }),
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

function bodyOf({ kind, detail, amount, rate, categoryId, date, payment, installments }) {
  return { kind, detail, amount, rate, categoryId, date, payment, installments };
}

async function save() {
  const saving = draft;
  const read = values();
  const body = bodyOf(read);
  const message = read.missing.length ? "Guardado para completar después" : `Guardado en ${store.categoryOf(read.categoryId)?.name}`;

  if (saving.expense || saving.undone) {
    const { id, version } = saving.expense ?? saving.undone;
    const more = saving.expense ? {} : { phrase: saving.text.trim(), discarded: false };
    await attempt(async () => {
      const { ok, current } = await store.change(id, version, { ...body, ...more });
      if (!ok) return changedElsewhere(current);
      finish(message, saving.undone && (() => undo(saving, id)));
    });
    return;
  }

  const { id, kept } = store.add({ phrase: saving.text.trim(), ...body });
  finish(message, () => undo(saving, id));
  if (!kept) notice("El teléfono no tiene lugar para guardar sin conexión. No cierres la app hasta que se envíe.");
  await attempt(() => store.send());
  render({ keepScroll: true });
}

function finish(message, onUndo) {
  leave();
  toast(message, onUndo);
}

/** The expense does not stay, and the phrase comes back to be corrected (LOAD-06). */
async function undo(saved, id) {
  await attempt(async () => {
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
