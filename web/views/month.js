// Mes: how the month he started is going (docs/specs/views.md), and where the next one begins (BUD-01).

import { biggest, daysLeft, deviationsOf, nameMonth } from "../rules/month.js";
import { capital, money, monthName, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { loadScreen, render, show } from "../shell.js";
import { categoryOf, data, draftMonth, expensesBetween, openBudget, openMonth, readBudgets, readPast, startedMonths } from "../store.js";
import * as build from "./build.js";
import * as category from "./category.js";
import * as income from "./income.js";
import { bar, figure, lineRow, named, notOnPhone, orNothing, toPay } from "./pieces.js";

export const key = "month";
export const title = () => "Mes";

export const nameOf = ({ startedOn }) => monthName(nameMonth(startedOn));

/** The past month he chose (VIEW-07); null is always the open one, also when a new one starts. */
let chosen = null;
/** The last answer of the server for a past month: its `budget` and its `expenses`. */
let answer = null;
let part = "plan";

export async function load() {
  await readBudgets();
  const past = startedMonths().find(({ id, endsOn }) => id === chosen && endsOn);
  if (!past) {
    chosen = null;
    return;
  }
  const read = await readPast(past);
  if (chosen === past.id) answer = read;
}

/** The month on the screen, or null if the phone does not have it. */
export const shown = () => (!chosen ? openBudget() : answer?.budget.id === chosen ? answer.budget : null);
/** Its expenses, from newest to oldest; null if the phone does not have them. */
export const expenses = () => expensesBetween({ from: shown().startedOn, to: shown().endsOn }, chosen && answer.expenses);

export const corner = () =>
  startedMonths().length > 1 && html`<select id="month" aria-label="Mes">${startedMonths().map(
    (one, i) => html`<option value="${one.id}" ${(chosen ? one.id === chosen : i === 0) && "selected"}>${capital(nameOf(one))} ${nameMonth(one.startedOn).slice(0, 4)}</option>`,
  )}</select>`;

export function onChange(target) {
  if (target.id !== "month") return;
  chosen = target.value === openMonth().id ? null : target.value;
  target.blur();
  render();
  loadScreen();
}

export function view() {
  const budget = shown();
  if (!budget && chosen) return notOnPhone("Los datos de ese mes");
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
    ${!chosen && draft && next}
    <div class="parts">${Object.entries(PARTS).map(([one, { label }]) => html`<button data-act="part" data-part="${one}" aria-pressed="${String(one === part)}">${label}</button>`)}</div>
    ${PARTS[part].view(budget)}
    ${!chosen && !draft && next}`;
}

function summary({ startedOn, endsOn, salaryCents, incomes, savingsCents, cardsDueCents, leftToShareCents, leftOverCents, lines }) {
  const spent = lines.reduce((sum, line) => sum + line.spent, 0);
  const committed = lines.reduce((sum, line) => sum + line.committed, 0);
  const used = spent + committed;
  const planned = lines.reduce((sum, line) => sum + (line.adjusted ?? 0), 0);
  const left = endsOn ? 0 : daysLeft(startedOn, today());
  const cameIn = incomes.reduce((sum, { cents }) => sum + cents, salaryCents);
  const rest = used > planned ? `Te pasaste por ${money(used - planned)}` : endsOn ? "" : `Quedan ${money(planned - used)}${left > 1 && used < planned ? ` para ${left} días` : ""}`;
  return html`<div class="hero">
    <div class="big">${money(spent)}</div>
    <span class="meta">usados de ${money(planned)}${toPay(committed)}. ${rest && `${rest}.`}</span>
    <div class="strip" aria-hidden="true">${lines
      .filter((line) => line.spent > 0)
      .map((line) => html`<i style="--c:${colorOf(line)};width:${(line.spent / Math.max(planned, spent)) * 100}%"></i>`)}</div>
    <div class="figures">
      ${figure(cameIn, "cobré")}
      ${figure(savingsCents, "al ahorro")}
      ${figure(cardsDueCents, "en tarjetas")}
      ${!endsOn ? figure(leftToShareCents, "sin repartir") : leftOverCents < 0 ? figure(-leftOverCents, "faltaron") : figure(leftOverCents, "sobraron")}
    </div>
  </div>`;
}

const colorOf = ({ categoryId }) => categoryOf(categoryId)?.color ?? "#8a8d91";
const nameOfLine = ({ categoryId, undetailed }) => {
  const one = categoryOf(categoryId);
  return one ? html`${named(one)}${undetailed && ", sin detallar"}` : "Sin categoría";
};

// ---------- the budget (VIEW-04) ----------

function plan(budget) {
  const { startedOn, endsOn, lines } = budget;
  const isUsed = ({ spent, committed, adjusted }) => spent || committed || adjusted;
  const unused = lines.filter((line) => !isUsed(line) && categoryOf(line.categoryId)?.role !== "card_charges");
  const rowOf = (line) => lineRow(line, { name: nameOfLine(line), color: colorOf(line), startedOn: !endsOn && startedOn, act: "category" });
  return html`${keyOf(lines.filter(isUsed), !endsOn)}
    <ul class="list" id="plan">${orNothing(lines.filter(isUsed).map(rowOf), "No estimaste ni gastaste nada.")}</ul>
    <p class="meta">Lo que comprás con tarjeta cuenta en el mes en que lo pagás.</p>
    ${!endsOn && unused.length > 0 && html`<h2 class="sec">Sin usar este mes</h2>
      <ul class="list" id="unused">${unused.map((line) => html`<li><button class="item" data-act="category" data-id="${line.categoryId}">${nameOfLine(line)}<span class="meta" aria-hidden="true">›</span></button></li>`)}</ul>`}
    ${income.incomes(budget)}`;
}

/** What each part of a bar is, only of the parts that some bar has. */
const keyOf = (lines, isOpen) => html`<ul class="meta parts-key" id="key" aria-label="Qué es cada parte de la barra">
  <li><i></i>lo que gastaste</li>
  ${lines.some(({ committed }) => committed > 0) && html`<li><i class="due"></i>lo que falta pagar</li>`}
  <li><i class="left"></i>${isOpen ? "lo que te queda" : "lo que sobró"}</li>
  ${lines.some(({ available }) => available < 0) && html`<li><i class="over"></i>lo que te pasaste</li>`}
  ${isOpen && html`<li><i class="now"></i>donde deberías ir hoy</li>`}
</ul>`;

// ---------- where he spends the most (VIEW-06) ----------

function top({ startedOn, lines, previousLines }) {
  const rows = biggest(lines, previousLines ?? [], data.categories);
  const total = rows.reduce((sum, { spent }) => sum + spent, 0);
  const max = Math.max(1, ...rows.flatMap(({ spent, before }) => [spent, before]));
  const previous = previousLines && startedMonths().find((one) => one.startedOn < startedOn);
  const compared = ({ spent, before }) => {
    if (!before) return `nada en ${nameOf(previous)}`;
    if (spent === before) return `igual que en ${nameOf(previous)}`;
    return `${money(Math.abs(spent - before))} ${spent > before ? "más" : "menos"} que en ${nameOf(previous)}`;
  };
  return html`<p class="meta">Sin contar deudas ni ahorro: <b class="num">${money(total)}</b>.</p>
    ${previous && html`<p class="meta key"><i></i>lo que gastaste en ${nameOf(previous)}</p>`}
    <ul class="list" id="top">${orNothing(
      rows.map((line) => html`<li><button class="planned" data-act="category" data-id="${line.categoryId}">
        <span class="between"><b>${nameOfLine(line)}</b><b class="num">${money(line.spent)}</b></span>
        ${bar({ color: colorOf(line), spent: line.spent, at: line.before || null, max })}
        <span class="between meta"><span>${Math.round((line.spent / total) * 100)}% del total</span>${previous && html`<span class="num right">${compared(line)}</span>`}</span>
        ${line.inside.length > 0 && html`<span class="meta num">${line.inside.map((one) => `${one.undetailed ? "Sin detallar" : categoryOf(one.categoryId)?.name} ${money(one.spent)}`).join(" · ")}</span>`}
      </button></li>`),
      "Todavía no gastaste nada.",
    )}</ul>`;
}

// ---------- what did not go as planned (VIEW-02) ----------

function deviations({ lines }) {
  const { over, unplanned, adjusted } = deviationsOf(lines);
  const list = (id, rows, amounts, empty) => html`<ul class="list" id="${id}">${orNothing(
    rows.map((line) => html`<li><button class="item" data-act="category" data-id="${categoryOf(line.categoryId)?.parentId ?? line.categoryId}">
      <span>${nameOfLine(line)}${amounts(line)[0] && html`<span class="meta">${amounts(line)[0]}</span>`}</span><span class="num right">${amounts(line)[1]}</span></button></li>`),
    empty,
  )}</ul>`;
  const original = (line) => (line.original === null ? "sin estimado" : money(line.original));
  return html`<h2>Te pasaste del plan</h2>
    ${list("over", over, ({ spent, adjusted: now, available }) => [`${money(spent)} de ${money(now)}`, html`<b class="pill bad">${money(-available)} de más</b>`], "En nada.")}
    <h2 class="sec">Gastaste sin estimarlo</h2>
    ${list("unplanned", unplanned, ({ spent }) => ["", html`<b>${money(spent)}</b>`], "Nada.")}
    <h2 class="sec">Cambios que hiciste al plan</h2>
    ${list("adjusted", adjusted, (line) => [line.reason ?? "Sin motivo", html`${original(line)} → <b>${money(line.adjusted)}</b>`], "Ninguno.")}`;
}

const PARTS = { plan: { label: "Presupuesto", view: plan }, top: { label: "Dónde gasto más", view: top }, deviations: { label: "Desviaciones", view: deviations } };

export const actions = {
  part({ dataset }) {
    part = dataset.part;
    render({ keepScroll: true });
  },
  category: ({ dataset }) => category.open(dataset.id || null),
  goOn: () => build.open(draftMonth().id),
  ...income.actions,
};

const self = { key, title, corner, view, load, onChange, get actions() { return actions; } };

/** Back to the open month, from building one. */
export function back() {
  chosen = null;
  part = "plan";
  show(self);
}
