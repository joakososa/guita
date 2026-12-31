// Armar el mes: he shares out what he was paid before starting (BUD-02, BUD-03, BUD-07, BUD-10 to BUD-12, BUD-14, BUD-19 to BUD-21). Each
// amount is saved when he leaves its field, so he can go away and come back.

import { nameMonth } from "../rules/month.js";
import { readFigures } from "../rules/phrase.js";
import { figures, money, monthName, today } from "../lib/format.js";
import { html, put } from "../lib/html.js";
import { attempt, notice, render, show, toast } from "../shell.js";
import { categoryOf, changeBudget, readBudget, readBudgets } from "../store.js";
import { wrongDay } from "./income.js";
import * as month from "./month.js";
import { dot, notOnPhone } from "./pieces.js";

export const key = "build";
export const tab = "month";

let id = null;
/** How the server has it. */
let budget = null;
/** What he wrote, by field, in cents: it is what counts on the screen. */
let written = new Map();
/** The fields that were not sent yet. */
const pending = new Set();

export function open(which, known = null) {
  id = which;
  budget = known;
  written = new Map();
  pending.clear();
  show(self);
}

export async function load() {
  const asked = id;
  const read = await readBudget(asked);
  if (asked === id) budget = read;
}

const name = () => monthName(nameMonth(budget.startedOn));
export const title = () => (budget ? `Armar ${name()}` : "Armar el mes");

// ---------- what there is ----------

const AMOUNTS = { salary: "salaryCents", savings: "savingsCents" };
/** The lines he can estimate: sub-categories, categories without them, and what goes straight to one that has them. */
const single = () => budget.lines.filter(({ categoryId }) => categoryId).flatMap((group) => (group.inside.length ? group.inside : [group]));
const centsOf = (field) => written.get(field) ?? (field in AMOUNTS ? budget[AMOUNTS[field]] : (single().find(({ categoryId }) => categoryId === field)?.adjusted ?? null));

function sums() {
  const planned = single().reduce((sum, { categoryId }) => sum + (centsOf(categoryId) ?? 0), 0);
  const cameIn = budget.incomes.reduce((sum, { cents }) => sum + cents, centsOf("salary"));
  return { planned, left: cameIn - centsOf("savings") - planned };
}

// ---------- the screen ----------

const amount = (field, label) =>
  html`<input class="in num" data-field="${field}" inputmode="decimal" autocomplete="off" aria-label="${label}" placeholder="0" value="${centsOf(field) !== null && figures(centsOf(field))}" />`;

export function view() {
  if (!budget) return notOnPhone("Los datos de ese mes");
  return html`<div class="hero">
      <label>¿Cuánto cobraste?<input class="big num" data-field="salary" inputmode="decimal" autocomplete="off" value="${figures(centsOf("salary"))}" /></label>
      <label class="day-paid">¿Qué día?<input id="startedOn" type="date" max="${today()}" value="${budget.startedOn}" /></label>
    </div>
    ${leftOver()}
    <ul class="list">
      <li class="item"><span><b>Ahorro</b><span class="meta">Lo que apartás. No es un gasto.</span></span>${amount("savings", "Ahorro")}</li>
    </ul>
    <h2 class="sec">Gastos</h2>
    <p class="meta">${budget.previousLines ? "Te sugiero lo que gastaste el mes anterior o, si no gastaste, lo que habías estimado. Si ya tenés que pagar más que eso, te sugiero lo que tenés que pagar." : "Es tu primer mes, así que solo te sugiero lo que ya tenés que pagar."}</p>
    ${budget.cardsDueCents > 0 && html`<p class="note" id="cards">De tarjetas pagás <b class="num">${money(budget.cardsDueCents)}</b> este mes. Ya está adentro de estos montos.</p>`}
    <ul class="list" id="lines">${budget.lines.filter(({ categoryId, committed, fixed }) => categoryId && (committed || fixed || categoryOf(categoryId)?.role !== "card_charges")).map(group)}</ul>
    <button class="btn link discard" data-act="discard">Descartar este mes</button>
    <div class="foot"><div id="foot">${foot()}</div>
      <div class="row"><button class="btn" data-act="leave">Volver</button><button class="btn primary grow" data-act="begin" ${sums().left < 0 && "disabled"}>Empezar ${name()}</button></div>
    </div>`;
}

/** What was left of the previous month, for him to add it or not, and what he already added (BUD-19). */
function leftOver() {
  const { previousLeftOverCents: left, incomes } = budget;
  const added = incomes.find(({ kind }) => kind === "left_over");
  if (added) return html`<div class="note" id="left-over"><p>Sumaste <b class="num">${money(added.cents)}</b> que te sobraron del mes anterior.</p><button class="btn link" data-act="takeOut" data-id="${added.id}">No sumarlo</button></div>`;
  return left > 0 && html`<div class="note" id="left-over"><p>Del mes anterior te sobraron <b class="num">${money(left)}</b>.</p><button class="btn" data-act="addLeftOver">Sumarlo</button></div>`;
}

function group(line) {
  const category = categoryOf(line.categoryId);
  const color = html`${dot(category)}<b>${category?.name}</b>`;
  if (!line.inside.length) return html`<li>${row(line, html`<span class="cat">${color}</span>`, category?.name)}</li>`;
  return html`<li><div class="item"><span class="cat">${color}</span><b class="num" data-sum="${line.categoryId}">${sumOf(line)}</b></div>
    <ul class="inside">${line.inside.map((one) => {
      const label = one.undetailed ? `${category?.name}, sin detallar` : categoryOf(one.categoryId)?.name;
      return html`<li>${row(one, label, label)}</li>`;
    })}</ul></li>`;
}

const sumOf = (line) => html`<span class="hidden">${categoryOf(line.categoryId)?.name}: </span>${money(line.inside.reduce((sum, { categoryId }) => sum + (centsOf(categoryId) ?? 0), 0))}`;

function row(line, content, label) {
  const before = budget.previousLines
    ?.flatMap((one) => (one.inside.length ? one.inside : [one]))
    .find((one) => one.categoryId === line.categoryId);
  const due = line.committed + line.fixed;
  return html`<div class="item"><span>${content}${due > 0 && html`<span class="meta num">a pagar ${money(due)}</span>`}${before && (before.adjusted !== null || before.spent !== 0) && html`<span class="meta num">${before.adjusted !== null && html`estimaste ${money(before.adjusted)}<br />`}gastaste ${money(before.spent)}</span>`}</span>${amount(line.categoryId, label)}</div>`;
}

function foot() {
  const { planned, left } = sums();
  return html`<div class="between"><b>${left < 0 ? "Te faltan recortar" : "Queda por repartir"}</b> <b class="left num ${left < 0 && "pill bad"}">${money(Math.abs(left))}</b></div>
    <p class="meta">Ya descontados ${money(planned)} de gastos y ${money(centsOf("savings"))} de ahorro.</p>`;
}

/** Only the numbers that depend on what he is writing, so that the field he is in stays as it is. */
function refreshSums() {
  put(document.querySelector("#foot"), foot());
  for (const element of document.querySelectorAll("[data-sum]")) put(element, sumOf(budget.lines.find(({ categoryId }) => categoryId === element.dataset.sum)));
  document.querySelector('[data-act="begin"]').disabled = sums().left < 0;
}

// ---------- what he writes ----------

let last = Promise.resolve();
/** One thing at a time: leaving a field saves it and the tap that took him out of it waits, so it has the last version. */
const inOrder = (task) => (last = last.then(() => attempt(task)));

export function onInput({ dataset, value }) {
  if (!dataset.field) return;
  written.set(dataset.field, readFigures(value) ?? 0);
  pending.add(dataset.field);
  refreshSums();
}

export function onChange(target) {
  if (target.id === "startedOn") return move(target.value);
  if (!pending.has(target.dataset.field)) return;
  target.value = figures(centsOf(target.dataset.field));
  inOrder(sendAll);
}

/** Everything he wrote and is not saved yet. What fails stays for the next time. */
async function sendAll() {
  for (const field of [...pending]) {
    const cents = centsOf(field);
    pending.delete(field);
    try {
      if (field in AMOUNTS) await patch({ [AMOUNTS[field]]: cents });
      else budget = (await changeBudget("POST", `/api/budgets/${id}/estimates`, { categoryId: field, cents })).current;
    } catch (error) {
      pending.add(field);
      throw error;
    }
  }
}

/** @returns whether it was saved; if not, it changed somewhere else and that is what he sees */
async function patch(changes) {
  const { ok, current } = await changeBudget("PATCH", `/api/budgets/${id}`, { version: budget.version, ...changes });
  budget = current;
  if (!ok) {
    written.clear();
    render({ keepScroll: true });
    notice("Este mes cambió en otro lado. Así está ahora.");
  }
  return ok;
}

const move = (startedOn) =>
  inOrder(async () => {
    const wrong = wrongDay(startedOn, budget.startedOn);
    if (wrong) notice(wrong);
    else await patch({ startedOn });
    render({ keepScroll: true });
  });

export const actions = {
  leave: () => inOrder(async () => {
    await sendAll();
    month.back();
  }),
  begin: () =>
    inOrder(async () => {
      await sendAll();
      const started = name();
      if (!(await patch({ confirmed: true }))) return;
      await readBudgets();
      month.back();
      toast(`Empezó ${started}`);
    }),
  addLeftOver: () => income("POST", `/api/budgets/${id}/incomes`, () => ({ id: crypto.randomUUID(), kind: "left_over", cents: budget.previousLeftOverCents, date: budget.startedOn })),
  takeOut: (button) =>
    income("PATCH", `/api/incomes/${button.dataset.id}`, () => ({ version: budget.incomes.find((one) => one.id === button.dataset.id).version, discarded: true })),
  discard: () =>
    inOrder(async () => {
      if (!(await patch({ discarded: true }))) return;
      const { id: taken, version } = budget;
      await readBudgets();
      month.back();
      toast("Descartado", () =>
        inOrder(async () => {
          await changeBudget("PATCH", `/api/budgets/${taken}`, { version, discarded: false });
          await readBudgets();
          render({ keepScroll: true });
        }),
      );
    }),
};

const income = (method, path, body) =>
  inOrder(async () => {
    budget = (await changeBudget(method, path, body())).current;
    render({ keepScroll: true });
  });

const self = { key, tab, title, view, load, onInput, onChange, actions };
