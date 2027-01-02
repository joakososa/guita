// A category of Mes: what it has inside, its expenses, and adjusting its plan (VIEW-04, BUD-04, BUD-05, BUD-16, BUD-17).

import { paymentsIn } from "../rules/credit.js";
import { groupPaceOf } from "../rules/month.js";
import { readFigures } from "../rules/phrase.js";
import { figures, money, shortDay, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, openSheet, render, show, toast } from "../shell.js";
import { cardOf, categoryOf, changeBudget, data, saveItem, spanOf } from "../store.js";
import * as loadView from "./load.js";
import * as month from "./month.js";
import { nameOf as paymentName } from "./due.js";
import { bar, figure, lineRow, notOnPhone, orNothing, row, toPay } from "./pieces.js";

export const key = "category";
export const tab = "month";

/** Null for what has no category yet. */
let id = null;

export function open(categoryId) {
  id = categoryId;
  show(self);
}

export const load = month.load;
export const title = () => categoryOf(id)?.name ?? "Sin categoría";

const groupOf = () => month.shown()?.lines.find(({ categoryId }) => categoryId === id);
/** The one that is adjusted: the category, one of its sub-categories, or what goes straight to it. */
const lineOf = (categoryId) => (groupOf()?.inside.length ? groupOf().inside : [groupOf()]).find((line) => line?.categoryId === categoryId);
const nameOf = (line) => (line.undetailed ? "Sin detallar" : (categoryOf(line.categoryId)?.name ?? "Sin categoría"));

export function view() {
  const group = groupOf();
  if (!group) return month.shown() ? html`<p>Este mes no tiene nada acá.</p>` : notOnPhone("Los datos de ese mes");
  const { startedOn, endsOn } = month.shown();
  const { spent, committed, original, adjusted, available, inside } = group;
  const pace = endsOn ? { expected: null, fast: false } : groupPaceOf(group, { startedOn, today: today(), categories: data.categories });
  return html`<div class="hero">
      <div class="big">${money(spent)}</div>
      <span class="meta">${adjusted === null ? "gastados, sin un estimado" : `gastados de ${money(adjusted)}`}${toPay(committed)}.</span>
      ${adjusted !== null && html`<div class="figures">
        ${available < 0 ? figure(-available, "de más") : figure(available, endsOn ? "sobraron" : "quedan")}
        ${original !== adjusted && (original === null ? html`<div>No estaba en el plan original</div>` : figure(original, "plan original"))}
      </div>`}
    </div>
    ${bar({ color: categoryOf(id)?.color, spent, committed, plan: adjusted, at: pace.expected })}
    ${pace.expected !== null && html`<p class="meta">Para hoy deberías ir por <b class="num">${money(Math.round(pace.expected / 100) * 100)}</b>${committed > 0 && ", contando lo que falta pagar"}.${pace.fast && available >= 0 && html` <b class="pill warn">Vas rápido.</b>`}</p>`}
    ${inside.length ? insideOf(inside, !endsOn && startedOn) : !endsOn && own(group)}
    ${expenses()}`;
}

const why = ({ reason }) => reason && html`<p class="meta">Motivo del ajuste: ${reason}</p>`;
const own = (line) =>
  id && html`${why(line)}<button class="btn wide" data-act="adjust" data-id="${id}">${line.adjusted === null ? "Agregar estimado" : "Ajustar"}</button>`;

const insideOf = (lines, startedOn) => html`<h2 class="sec">Sub-categorías</h2>
  ${startedOn && html`<p class="meta">Tocá una para ajustarla.</p>`}
  <ul class="list" id="inside">${lines.map((line) => lineRow(line, { name: nameOf(line), color: categoryOf(id)?.color, startedOn, act: startedOn ? "adjust" : null }))}</ul>`;

/** What goes on a card or repeats and counts this month, paid or not (BUD-22). */
function toPayThisMonth() {
  const isCharges = categoryOf(id)?.role === "card_charges";
  const isMine = ({ kind, categoryId }) => (kind === "charges" ? isCharges : categoryId === id || (id && categoryOf(categoryId)?.parentId === id));
  const mine = paymentsIn(data.payments, spanOf(month.shown())).flatMap((payment) => payment.lines.filter(isMine).map((line) => ({ line, payment })));
  const when = ({ paidOn, dueOn }) => (paidOn ? `pagado el ${shortDay(paidOn)}` : dueOn ? `${dueOn < today() ? "venció" : "vence"} el ${shortDay(dueOn)}` : "sin fecha");
  return mine.length > 0 && html`<h2 class="sec">${mine.some(({ line }) => line.kind === "debt") ? "Tarjetas, recurrentes y deudas" : "Tarjetas y recurrentes"}</h2>
    <ul class="list" id="to-pay">${mine.map(({ line, payment }) => html`<li class="item"><span>${line.kind === "charges" ? "Impuestos y cargos" : line.kind === "debt" ? paymentName(payment) : line.detail}<span class="meta">${[
      line.kind === "debt" && line.detail,
      line.of > 1 && `Cuota ${line.number} de ${line.of}`,
      cardOf(payment.cardId)?.name,
      when(payment),
    ].filter(Boolean).join(" · ")}</span></span><b class="num">${money(line.pesosCents)}</b></li>`)}</ul>`;
}

function expenses() {
  const known = month.expenses();
  if (!known) return notOnPhone("Los gastos de ese mes");
  const mine = known.filter(({ parts }) => parts.some(({ categoryId }) => categoryId === id || (id && categoryOf(categoryId)?.parentId === id)));
  const isCard = ({ payment }) => payment.method === "card";
  const withCard = mine.filter((one) => isCard(one) && !one.fromMonth);
  return html`${toPayThisMonth()}<h2 class="sec">Gastos</h2>
    <ul class="list" id="expenses">${orNothing(mine.filter((one) => !isCard(one)).map(row), "Todavía no gastaste nada acá.")}</ul>
    ${withCard.length > 0 && html`<h2 class="sec">Compraste con tarjeta</h2>
      <p class="meta">Cada una cuenta en el mes en que la pagás.</p>
      <ul class="list" id="with-card">${withCard.map(row)}</ul>`}`;
}

// ---------- adjusting ----------

function adjust({ dataset }) {
  const line = lineOf(dataset.id);
  const category = categoryOf(line.categoryId);
  const before = line.adjusted;
  openSheet(
    html`<h2>${line.undetailed ? `${category.name}, sin detallar` : category.name}</h2>
      <label>¿Cuánto planeás gastar este mes?<input name="cents" inputmode="decimal" autocomplete="off" placeholder="0" value="${before !== null && figures(before)}" /></label>
      <label>Motivo<input name="reason" maxlength="200" autocomplete="off" placeholder="Opcional" /></label>
      <label class="check"><input type="checkbox" name="ongoing" /><span>De acá en adelante<span class="meta">El mes que viene te sugiero este monto, y no lo que gastaste.</span></span></label>
      <label class="check"><input type="checkbox" name="atOnce" ${category.paced === false && "checked"} /><span>Se paga de una vez<span class="meta">Como un alquiler. No te aviso si vas rápido.</span></span></label>
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Guardar</button></div>`,
    (text, form) => {
      const isEmpty = !text.trim();
      if (!isEmpty && !/\d/.test(text)) return "Poné el monto en números.";
      const cents = readFigures(text) ?? 0;
      const reason = form.get("reason").trim();
      const ongoing = form.has("ongoing");
      const paced = !form.has("atOnce");
      const isPlan = isEmpty ? before !== null : cents !== before || !!reason || ongoing;
      attempt(async () => {
        if (paced !== (category.paced !== false)) await saveItem("categories", category, { paced });
        if (isPlan) await changeBudget("POST", `/api/budgets/${data.budget.id}/estimates`, { id: crypto.randomUUID(), categoryId: category.id, cents, ongoing, reason: reason || null });
        render({ keepScroll: true });
        if (isPlan) toast(`${category.name}: ${money(cents)} en ${month.nameOf(data.budget)}`);
      });
      return null;
    },
  );
}

export const actions = {
  adjust,
  change({ dataset }) {
    const expense = month.expenses()?.find((one) => one.id === dataset.id);
    if (expense) loadView.open(expense, self);
  },
};

const self = { key, tab, title, view, load, get actions() { return actions; } };
