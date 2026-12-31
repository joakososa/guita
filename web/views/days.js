// Días: the expenses of each day of a month (DAY-01 to DAY-05).

import { addUp } from "../rules/categories.js";
import { capital, dayName, daysIn, money, monthName, monthsUntil, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { categoryOf, data, monthOf, readMonth } from "../store.js";
import { loadScreen, render } from "../shell.js";
import * as loadView from "./load.js";
import { notOnPhone, row } from "./pieces.js";

export const key = "days";
export const title = () => "Días";

const MONTHS_BACK = 24;
/** The month he chose; null is always the current one, also when the month changes with the app open. */
let chosen = null;
/** The last answer of the server, only for its month. */
let answer = null;

const month = () => chosen ?? today().slice(0, 7);

export async function load() {
  const asked = month();
  const read = await readMonth(asked);
  if (asked === month()) answer = { month: asked, ...read };
}

const shown = () => monthOf(month(), answer?.month === month() ? answer : null);
const count = (n) => `${n} ${n === 1 ? "movimiento" : "movimientos"}`;
const shortDay = (day) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;

export const corner = () => html`<select id="month" aria-label="Mes">${monthsUntil(today().slice(0, 7), MONTHS_BACK).map(
  (one) => html`<option value="${one}" ${one === month() && "selected"}>${capital(monthName(one))} ${one.slice(0, 4)}</option>`,
)}</select>`;

export function view() {
  const known = shown();
  if (!known) return notOnPhone(`Los gastos de ${monthName(month())}`);
  const { expenses, totals } = known;
  const top = totals.days.find(({ date }) => date === totals.topDay);
  return html`<div class="hero">
      <div class="big">${totals.count}</div>
      <span class="meta">${totals.count === 1 ? "movimiento" : "movimientos"} en ${monthName(month())}.${top && ` El día más caro fue el ${shortDay(top.date)}, con ${money(top.spentCents)}.`}</span>
      ${chart(totals.days, top?.spentCents ?? 0)}
    </div>
    ${totals.days.length > 0 && html`<p class="meta">Compará los de Mercado Pago con el historial de la app: tienen que ser la misma cantidad.</p>`}
    <ul class="list" id="days">${totals.days.map((day) => dayRow(day, expenses.filter(({ date }) => date === day.date)))}</ul>`;
}

/** A column per day, with the colours of its categories. What it says is also in the text. */
function chart(days, max) {
  if (!max) return "";
  const byDate = new Map(days.map((day) => [day.date, day]));
  const all = daysIn(month());
  return html`<div class="columns" aria-hidden="true">${all.map((date) => {
      const day = byDate.get(date);
      if (!day?.spentCents) return html`<div></div>`;
      return html`<div class="spent" style="height:${Math.max(4, (day.spentCents / max) * 100)}%">${addUp(day.categories, data.categories).map(
        ({ categoryId, cents }) => html`<i style="--c:${categoryOf(categoryId)?.color ?? "#8a8d91"};flex:${cents} 0 0"></i>`,
      )}</div>`;
    })}</div>
    <div class="axis meta" aria-hidden="true"><span>${shortDay(all[0])}</span><span>${shortDay(all.at(-1))}</span></div>`;
}

function dayRow({ date, count: total, accountCount, outCents, cardCents }, expenses) {
  const name = dayName(date, today());
  const amounts = [(outCents !== 0 || !cardCents) && html` · salió <span class="num">${money(outCents)}</span>`, cardCents !== 0 && html` · a tarjeta <span class="num">${money(cardCents)}</span>`];
  return html`<li class="day" data-date="${date}">
    <div>${Number(date.slice(8))}<small>${name.split(" ")[0]}</small></div>
    <div>
      <div class="total"><b>${count(total)}</b><span class="meta">${accountCount} con Mercado Pago${amounts}</span></div>
      <ul class="list">${expenses.map(row)}</ul>
    </div>
  </li>`;
}

export function onChange(target) {
  if (target.id !== "month") return;
  chosen = target.value === today().slice(0, 7) ? null : target.value;
  target.blur();
  render();
  loadScreen();
}

const self = { key, title, corner, view, load, onChange, get actions() { return actions; } };

export const actions = {
  change(button) {
    const expense = shown().expenses.find(({ id }) => id === button.dataset.id);
    if (expense) loadView.open(expense, self);
  },
};
