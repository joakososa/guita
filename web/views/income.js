// What came in and what he set apart in a month: starting one, adding another income, correcting and undoing (BUD-01, BUD-07,
// BUD-08, BUD-13, BUD-14, BUD-18). Each one is a sheet over Mes.

import { readFigures } from "../rules/phrase.js";
import { capital, figures, money, shortDay, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, closeSheet, notice, openSheet, render, toast } from "../shell.js";
import { changeBudget, data, draftMonth, openMonth } from "../store.js";
import * as build from "./build.js";
import { load, nameOf, shown } from "./month.js";

/** Why a month cannot start that day, or null. `startedOn` is when it starts now, if it already exists. */
export function wrongDay(day, startedOn = null) {
  const others = data.budgets.filter((one) => one.startedOn !== startedOn);
  const before = others.find((one) => !startedOn || one.startedOn < startedOn);
  const after = startedOn && others.findLast((one) => one.startedOn > startedOn);
  if (!day || day > today()) return "El día tiene que ser hasta hoy.";
  if (before && day <= before.startedOn) return `Tiene que ser después del ${shortDay(before.startedOn)}, cuando empezó ${nameOf(before)}.`;
  if (after && day >= after.startedOn) return `Tiene que ser antes del ${shortDay(after.startedOn)}, cuando empezó ${nameOf(after)}.`;
  return null;
}

// ---------- the list ----------

const wordsOf = ({ kind, detail }) => detail ?? (kind === "left_over" ? "Lo que sobró del mes anterior" : "Otro ingreso");
const rowOf = (act, id, name, about, cents) =>
  html`<li><button class="item" data-act="${act}" data-id="${id}"><span>${name}${about && html`<span class="meta">${about}</span>`}</span><b class="num">${money(cents)}</b></button></li>`;

export const incomes = ({ startedOn, endsOn, salaryCents, incomes: others, cardsCents, savingsCents }) => html`<h2 class="sec">Lo que cobraste y apartaste</h2>
  <ul class="list" id="incomes">
    ${rowOf("editMonth", null, "Sueldo", `Cobrado el ${shortDay(startedOn)}`, salaryCents)}
    ${others.map((one) => rowOf("income", one.id, wordsOf(one), `El ${shortDay(one.date)}`, one.cents))}
    ${rowOf("editMonth", null, "Tarjetas", "El total de los resúmenes que pagás este mes", cardsCents)}
    ${rowOf("editMonth", null, "Ahorro", "No es un gasto", savingsCents)}
  </ul>
  ${!endsOn && draftMonth() && html`<button class="btn wide" data-act="addIncome">Sumar otro ingreso</button>`}`;

// ---------- the sheets ----------

const amount = (label, name, cents) => html`<label>${label}<input name="${name}" inputmode="decimal" autocomplete="off" placeholder="0" value="${cents ? figures(cents) : ""}" /></label>`;
const dayField = (day) => html`<label>¿Qué día?<input name="day" type="date" value="${day}" max="${today()}" /></label>`;
const buttons = (text) => html`<p class="pill bad" data-error hidden></p>
  <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">${text}</button></div>`;

/** Saves and shows how the month is now; `undo` is for the toast. */
const save = (method, path, body, text, undo) =>
  attempt(async () => {
    const { ok, current } = await changeBudget(method, path, body);
    await load();
    render({ keepScroll: true });
    if (!ok) notice("Este mes cambió en otro lado. Así está ahora.");
    else if (text) toast(text, undo && (() => undo(current)));
  });

/** The salary of the last month is already there (BUD-01), and the day is today (BUD-07). */
const newMonth = () =>
  openSheet(html`<h2>Cobré</h2>${amount("¿Cuánto cobraste?", "salary", openMonth()?.salaryCents)}${dayField(today())}${buttons("Armar el mes")}`, (text, form) => {
    const salaryCents = readFigures(text);
    if (!salaryCents) return "Poné cuánto cobraste.";
    const wrong = wrongDay(form.get("day"));
    if (wrong) return wrong;
    attempt(async () => {
      const { current } = await changeBudget("POST", "/api/budgets", { id: crypto.randomUUID(), startedOn: form.get("day"), salaryCents });
      build.open(current.id, current);
    });
    return null;
  });

function income(one = null) {
  const { id: budgetId } = shown();
  openSheet(
    html`<h2>${one ? wordsOf(one) : "Otro ingreso"}</h2>
      ${!one && html`<p class="meta">Se suma a ${nameOf(shown())}, sin cerrar el mes.</p>`}
      ${amount("¿Cuánto?", "cents", one?.cents)}
      <label>¿Qué fue?<input name="detail" maxlength="200" autocomplete="off" placeholder="Aguinaldo" value="${one?.detail}" /></label>
      ${dayField(one?.date ?? today())}
      ${one && html`<button type="button" class="btn link discard" data-act="takeOut" data-id="${one.id}">Sacar este ingreso</button>`}
      ${buttons("Guardar")}`,
    (text, form) => {
      const cents = readFigures(text);
      const date = form.get("day");
      if (!cents) return "Poné cuánto fue.";
      if (!date || date > today()) return "El día tiene que ser hasta hoy.";
      const body = { cents, date, detail: form.get("detail").trim() || null };
      if (one) save("PATCH", `/api/incomes/${one.id}`, { version: one.version, ...body });
      else save("POST", `/api/budgets/${budgetId}/incomes`, { id: crypto.randomUUID(), ...body }, `Sumaste ${money(cents)}`);
      return null;
    },
  );
}

function editMonth() {
  const month = shown();
  const canUndo = !month.endsOn && !draftMonth();
  openSheet(
    html`<h2>${capital(nameOf(month))}</h2>
      ${amount("¿Cuánto cobraste?", "salary", month.salaryCents)}${dayField(month.startedOn)}${amount("Tarjetas", "cards", month.cardsCents)}${amount("Ahorro", "savings", month.savingsCents)}
      ${canUndo && html`<button type="button" class="btn link discard" data-act="undoMonth">Deshacer este Cobré</button>`}
      ${buttons("Guardar")}`,
    (text, form) => {
      const salaryCents = readFigures(text);
      const startedOn = form.get("day");
      if (!salaryCents) return "Poné cuánto cobraste.";
      const wrong = startedOn !== month.startedOn && wrongDay(startedOn, month.startedOn);
      if (wrong) return wrong;
      const centsOf = (name) => readFigures(form.get(name)) ?? 0;
      save("PATCH", `/api/budgets/${month.id}`, { version: month.version, salaryCents, startedOn, cardsCents: centsOf("cards"), savingsCents: centsOf("savings") });
      return null;
    },
  );
}

export const actions = {
  /** With a month open, it may be another income for it (BUD-18). */
  paid() {
    const open = openMonth();
    if (!open) return newMonth();
    openSheet(html`<h2>Cobré</h2>
      <button type="button" class="btn wide" data-act="newMonth">Mi sueldo: empieza un mes nuevo</button>
      <button type="button" class="btn wide" data-act="addIncome">Otro ingreso: se suma a ${nameOf(open)}</button>
      <button type="button" class="btn link discard" data-act="close">Cancelar</button>`);
  },
  newMonth() {
    closeSheet();
    newMonth();
  },
  addIncome() {
    closeSheet();
    income();
  },
  income: ({ dataset }) => income(shown().incomes.find(({ id }) => id === dataset.id)),
  editMonth,
  takeOut({ dataset }) {
    closeSheet();
    const { id, version } = shown().incomes.find((one) => one.id === dataset.id);
    save("PATCH", `/api/incomes/${id}`, { version, discarded: true }, "Sacado", () => save("PATCH", `/api/incomes/${id}`, { version: version + 1, discarded: false }));
  },
  undoMonth() {
    closeSheet();
    const month = shown();
    save("PATCH", `/api/budgets/${month.id}`, { version: month.version, discarded: true }, `Deshiciste el Cobré de ${nameOf(month)}`, ({ version }) =>
      save("PATCH", `/api/budgets/${month.id}`, { version, discarded: false }),
    );
  },
};
