// Mes: how the month he started is going (docs/specs/views.md), and where the next one begins (BUD-01).

import { readFigures } from "../rules/phrase.js";
import { daysLeft, nameMonth } from "../rules/month.js";
import { figures, money, monthName, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, openSheet, show } from "../shell.js";
import { categoryOf, changeBudget, data, draftMonth, openMonth, readBudgets } from "../store.js";
import * as build from "./build.js";
import * as category from "./category.js";
import { figure, lineRow, named, orNothing } from "./pieces.js";

export const key = "month";
export const title = () => "Mes";

export const load = readBudgets;

export const nameOf = ({ startedOn }) => monthName(nameMonth(startedOn));

export function view() {
  const { budget } = data;
  const draft = draftMonth();
  const next = draft
    ? html`<button class="btn primary wide" data-act="goOn">Seguir armando ${nameOf(draft)}</button>`
    : html`<button class="btn ${!budget && "primary"} wide" data-act="paid">Cobré</button>`;
  if (!budget) {
    return html`<div class="hero"><p class="said">Todavía no empezaste ningún mes.</p></div>
      <p>Tu mes va de cobro a cobro. Cuando cobres, decí cuánto y repartilo entre tus categorías. Mientras gastás, acá ves cuánto te queda en cada una.</p>
      ${next}`;
  }
  return html`${summary(budget)}
    ${draft && next}
    ${plan(budget)}
    ${!draft && next}`;
}

function summary({ startedOn, salaryCents, incomes, savingsCents, cardsCents, leftToShareCents, lines }) {
  const spent = lines.reduce((sum, line) => sum + line.spent, 0);
  const planned = lines.reduce((sum, line) => sum + (line.adjusted ?? 0), 0);
  const left = daysLeft(startedOn, today());
  const cameIn = incomes.reduce((sum, { cents }) => sum + cents, salaryCents);
  return html`<div class="hero">
    <div class="big">${money(spent)}</div>
    <span class="meta">usados de ${money(planned)}. ${spent > planned ? `Te pasaste por ${money(spent - planned)}` : `Quedan ${money(planned - spent)}`}${left > 1 && spent < planned && ` para ${left} días`}.</span>
    <div class="strip" aria-hidden="true">${lines
      .filter((line) => line.spent > 0)
      .map((line) => html`<i style="--c:${categoryOf(line.categoryId)?.color ?? "#8a8d91"};width:${(line.spent / Math.max(planned, spent)) * 100}%"></i>`)}</div>
    <div class="figures">
      ${figure(cameIn, "cobré")}
      ${figure(savingsCents, "al ahorro")}
      ${figure(cardsCents, "en tarjetas")}
      ${figure(leftToShareCents, "sin repartir")}
    </div>
  </div>`;
}

// ---------- the budget (VIEW-04) ----------

function plan({ startedOn, lines }) {
  const isUsed = ({ spent, adjusted }) => spent || adjusted;
  const unused = lines.filter((line) => !isUsed(line) && categoryOf(line.categoryId)?.role !== "card_charges");
  return html`<h2>Presupuesto</h2>
    <p class="meta key"><i></i>donde deberías ir hoy</p>
    <ul class="list" id="plan">${orNothing(lines.filter(isUsed).map((group) => planRow(group, startedOn)), "Todavía no estimaste ni gastaste nada.")}</ul>
    <p class="meta">Lo que pagaste con tarjeta no cuenta todavía: entra por lo que pagás de tarjetas en el mes.</p>
    ${unused.length > 0 && html`<h2 class="sec">Sin usar este mes</h2>
      <ul class="list" id="unused">${unused.map(({ categoryId }) => html`<li><button class="item" data-act="category" data-id="${categoryId}">${named(categoryOf(categoryId))}<span class="meta" aria-hidden="true">›</span></button></li>`)}</ul>`}`;
}

const planRow = (group, startedOn) => {
  const one = categoryOf(group.categoryId);
  return lineRow(group, { name: one ? named(one) : "Sin categoría", color: one?.color, startedOn, act: "category" });
};


// ---------- the next month ----------

export const actions = {
  category: ({ dataset }) => category.open(dataset.id || null),
  goOn: () => build.open(draftMonth().id),
  /** The salary of the last month is already there (BUD-01), and the day is today (BUD-07). */
  paid: () =>
    openSheet(
      html`<h2>Cobré</h2>
        <label>¿Cuánto cobraste?<input name="salary" inputmode="decimal" autocomplete="off" value="${openMonth() && figures(openMonth().salaryCents)}" /></label>
        <label>¿Qué día?<input name="day" type="date" value="${today()}" max="${today()}" /></label>
        <p class="pill bad" data-error hidden></p>
        <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Armar el mes</button></div>`,
      (text, form) => {
        const salaryCents = readFigures(text);
        const startedOn = form.get("day");
        const last = openMonth();
        if (!salaryCents) return "Poné cuánto cobraste.";
        if (!startedOn || startedOn > today()) return "Fijate el día.";
        if (last && startedOn <= last.startedOn) return `Tiene que ser después de cuando empezó ${nameOf(last)}.`;
        attempt(async () => {
          const { current } = await changeBudget("POST", "/api/budgets", { id: crypto.randomUUID(), startedOn, salaryCents });
          build.open(current.id, current);
        });
        return null;
      },
    ),
};

export const back = () => show({ key, title, view, load, actions });
