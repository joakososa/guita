// Días: the expenses of each day of a month (DAY-01 to DAY-05): his, from one payday to the next (VIEW-08).

import { addUp } from "../rules/categories.js";
import { daysOf } from "../rules/days.js";
import { lastDay, nameMonth, periodsUntil } from "../rules/month.js";
import { capital, dayName, daysBetween, money, monthName, shortDay, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { categoryOf, data, expensesBetween, readExpenses, startedMonths } from "../store.js";
import { loadScreen, render } from "../shell.js";
import * as loadView from "./load.js";
import { notOnPhone, row } from "./pieces.js";

export const key = "days";
export const title = () => "Días";

const MONTHS_BACK = 24;
/** The first day of the month he chose; null is always the current one, also when the month changes with the app open. */
let chosen = null;
/** The last answer of the server, only for the month that starts on `from`. */
let answer = null;

const periods = () => periodsUntil(today(), startedMonths(), MONTHS_BACK);
const period = () => periods().find(({ from }) => from === chosen) ?? periods()[0];
/** What he calls it. The calendar month that his first one cut (BUD-09) says until when it goes: it may have the same name. */
const nameOf = ({ from, isHis }) => monthName(isHis ? nameMonth(from) : from.slice(0, 7));
const isCut = ({ to, isHis }) => !isHis && startedMonths().some(({ startedOn }) => startedOn.slice(0, 7) === to.slice(0, 7));
const labelOf = (one) => (isCut(one) ? `Hasta el ${shortDay(one.to)}` : `${capital(nameOf(one))} ${(one.isHis ? nameMonth(one.from) : one.from).slice(0, 4)}`);

export async function load() {
  const asked = period();
  const expenses = await readExpenses(asked);
  if (asked.from === period().from) answer = { from: asked.from, expenses };
}

/** Null if the phone does not have them. */
const shown = () => expensesBetween(period(), answer?.from === period().from ? answer.expenses : null);
const count = (n) => `${n} ${n === 1 ? "movimiento" : "movimientos"}`;

/** His months are chosen by their first day, and the calendar ones by their month. */
const valueOf = ({ from, isHis }) => (isHis ? from : from.slice(0, 7));

export const corner = () => html`<select id="month" aria-label="Mes">${periods().map(
  (one) => html`<option value="${valueOf(one)}" ${one.from === period().from && "selected"}>${labelOf(one)}</option>`,
)}</select>`;

export function view() {
  const expenses = shown();
  if (!expenses) return notOnPhone(`Los gastos de ${nameOf(period())}`);
  const totals = daysOf(expenses);
  const top = totals.days.find(({ date }) => date === totals.topDay);
  return html`<div class="hero">
      <div class="big">${totals.count}</div>
      <span class="meta">${totals.count === 1 ? "movimiento" : "movimientos"} en ${nameOf(period())}${isCut(period()) && `, hasta el ${shortDay(period().to)}`}.${top && ` El día más caro fue el ${shortDay(top.date)}, con ${money(top.spentCents)}.`}</span>
      ${chart(totals.days, top?.spentCents ?? 0)}
    </div>
    ${totals.days.length > 0 && html`<p class="meta">Compará los de Mercado Pago con el historial de la app: tienen que ser la misma cantidad.</p>`}
    <ul class="list" id="days">${totals.days.map((day) => dayRow(day, expenses.filter(({ date }) => date === day.date)))}</ul>`;
}

/** A column per day, with the colours of its categories. What it says is also in the text. */
function chart(days, max) {
  if (!max) return "";
  const byDate = new Map(days.map((day) => [day.date, day]));
  const { from, to } = period();
  const all = daysBetween(from, to ?? lastDay(from, today()));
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
  const [current] = periods();
  chosen = target.value === valueOf(current) ? null : periods().find((one) => valueOf(one) === target.value).from;
  target.blur();
  render();
  loadScreen();
}

const self = { key, title, corner, view, load, onChange, get actions() { return actions; } };

export const actions = {
  change(button) {
    const expense = shown().find(({ id }) => id === button.dataset.id);
    if (expense) loadView.open(expense, self);
  },
};
