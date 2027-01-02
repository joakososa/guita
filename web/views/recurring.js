// Gastos recurrentes: what repeats every month until he stops it (CRED-03, CRED-16).

import { addMonths, holdingIn, statementOf } from "../rules/credit.js";
import { tree } from "../rules/categories.js";
import { readFigures } from "../rules/phrase.js";
import { capital, figures, money, monthName, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, closeSheet, notice, openSheet, render, toast } from "../shell.js";
import { cardOf, categoryOf, data, saveItem } from "../store.js";
import { backToMore, dot, orNothing, paidWith, PAYMENTS } from "./pieces.js";

export const key = "recurring";
export const title = () => "Gastos recurrentes";

/** The month it is now for that way of paying: on a card, the one its open statement closes in. */
export function monthOf({ method, cardId }, day = today()) {
  const dates = method === "card" ? (cardOf(cardId)?.dates ?? []) : [];
  return dates.length ? statementOf(day, dates).month : day.slice(0, 7);
}
const isStopped = ({ untilMonth, payment }) => untilMonth !== null && untilMonth < monthOf(payment);
/** Undone right after creating it: it never had a month. */
const isNothing = ({ untilMonth, fromMonth }) => untilMonth !== null && untilMonth < fromMonth;

export function view() {
  const all = data.recurring.filter((one) => !isNothing(one));
  const stopped = all.filter(isStopped);
  return html`${backToMore}
    <p class="meta">Se repiten todos los meses hasta que los des de baja. No hace falta que los cargues de nuevo.</p>
    <ul class="list" id="recurring">${orNothing(all.filter((one) => !isStopped(one)).map(row), "Todavía no tenés ninguno.")}</ul>
    <button class="btn wide" data-act="add">Agregar gasto recurrente</button>
    ${stopped.length > 0 && html`<h2 class="sec">Dados de baja</h2><ul class="list" id="stopped">${stopped.map(
      (one) => html`<li class="item"><span>${one.detail}<span class="meta">El último fue el de ${monthName(one.untilMonth)}</span></span><button class="btn link" data-act="bringBack" data-id="${one.id}">Volver a activar</button></li>`,
    )}</ul>`}`;
}

function row(one) {
  const { detail, categoryId, payment, day, currency, amounts, fromMonth, untilMonth } = one;
  const when = payment.method === "card" ? "con el resumen" : day ? `el ${day}` : "sin fecha";
  const now = monthOf(payment);
  const note = untilMonth ? `, hasta ${monthName(untilMonth)}` : fromMonth > now ? `, desde ${monthName(fromMonth)}` : "";
  return html`<li><button class="item" data-act="edit" data-id="${one.id}"><span><span class="cat">${dot(categoryOf(categoryId))}<span>${detail}</span></span>
    <span class="meta">${categoryOf(categoryId)?.name} · ${paidWith(payment)}, ${when}${note}</span></span><b class="num">${money(holdingIn(amounts, now).cents, currency)}</b></button></li>`;
}

// ---------- adding and changing ----------

/** The categories and sub-categories he can choose. Deuda too, for what somebody else gives him back; the charges of a card come from its statement. */
export const categoryOptions = (chosen) =>
  tree(data.categories.filter(({ id, archivedAt, role }) => id === chosen || (!archivedAt && role !== "card_charges"))).flatMap(({ category, inside }) =>
    [category, ...inside].map((one) => html`<option value="${one.id}" ${one.id === chosen && "selected"}>${one === category ? "" : `${category.name} › `}${one.name}</option>`),
  );
const monthOptions = (months) => months.map((month) => html`<option value="${month}">${capital(monthName(month))}</option>`);

function edit(one = null) {
  const now = one ? monthOf(one.payment) : today().slice(0, 7);
  const last = one?.amounts.at(-1);
  const isCard = one?.payment.method === "card";
  openSheet(
    html`<h2>${one ? "Cambiar gasto recurrente" : "Agregar gasto recurrente"}</h2>
      <label>¿Qué es?<input name="detail" maxlength="200" autocomplete="off" placeholder="Alquiler" value="${one?.detail}" /></label>
      <div class="two"><label>Monto por mes${one?.currency === "USD" && ", en dólares"}<input name="cents" inputmode="decimal" autocomplete="off" placeholder="0" value="${last && figures(last.cents)}" /></label>
        ${one
          ? html`<label>El monto, desde<select name="from">${monthOptions([now, addMonths(now, 1)].filter((month) => month >= last.from).concat(last.from > addMonths(now, 1) ? last.from : []))}</select></label>`
          : html`<label>Moneda<select name="currency"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></label>`}</div>
      <label>Categoría<select name="categoryId">${!one && html`<option value="">Elegí una</option>`}${categoryOptions(one?.categoryId)}</select></label>
      ${!one && html`<div class="two"><label>¿Cómo se paga?<select name="payment">${["account", "cash"].map((method) => html`<option value="${method}">${PAYMENTS[method]}</option>`)}${data.cards
        .filter(({ archivedAt }) => !archivedAt)
        .map((card) => html`<option value="${card.id}">${card.name}</option>`)}</select></label>
        <label>Desde<select name="fromMonth">${monthOptions([now, addMonths(now, 1)])}</select></label></div>`}
      ${!isCard && html`<label id="day-field">Día en que vence<input name="day" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="Opcional" value="${one?.day}" /></label>`}
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Guardar</button></div>
      ${one && html`<button type="button" class="btn link discard" data-act="stop" data-id="${one.id}">Dar de baja</button>`}`,
    (_, form) => {
      const detail = form.get("detail").trim();
      const cents = readFigures(form.get("cents"));
      const day = (form.get("day") ?? "").trim();
      const chosen = form.get("payment");
      const onCard = one ? isCard : !PAYMENTS[chosen];
      if (!detail) return "Poné qué es.";
      if (!cents) return "Poné cuánto es por mes.";
      if (!form.get("categoryId")) return "Elegí una categoría.";
      if (!onCard && day && !(/^\d+$/.test(day) && Number(day) >= 1 && Number(day) <= 31)) return "El día va del 1 al 31.";
      const body = { detail, categoryId: form.get("categoryId"), day: onCard || !day ? null : Number(day) };
      if (!one) {
        const payment = onCard ? { method: "card", cardId: chosen } : { method: chosen };
        save(null, { ...body, payment, currency: form.get("currency"), fromMonth: form.get("fromMonth"), cents });
      } else save(one, { ...body, ...(cents !== last.cents && { amount: { from: form.get("from"), cents } }) });
      return null;
    },
  );
}

/** One on a card is due with its statement: it has no day of its own (CRED-04). */
export function onChange(target) {
  if (target.name !== "payment") return;
  document.querySelector("#day-field").hidden = !PAYMENTS[target.value];
}

const save = (one, body, text, undo) =>
  attempt(async () => {
    const { ok, current } = await saveItem("recurring", one, body);
    render({ keepScroll: true });
    if (!ok) notice(`“${current.detail}” cambió en otro lado. Así está ahora.`);
    else if (text) toast(text, () => undo(current));
  });

// ---------- stopping it and bringing it back ----------

const find = ({ dataset }) => data.recurring.find(({ id }) => id === dataset.id);

function stop(button) {
  const one = find(button);
  const now = monthOf(one.payment);
  closeSheet();
  openSheet(html`<h2>Dar de baja ${one.detail}</h2>
    <p>¿Cuál es el último que pagás?</p>
    ${[now, addMonths(now, -1)].map((month) => (month < one.fromMonth ? addMonths(one.fromMonth, -1) : month)).filter((month, i, all) => month !== all[i - 1]).map(
      (month) => html`<button type="button" class="btn wide" data-act="stopAt" data-id="${one.id}" data-month="${month}">${month < one.fromMonth ? "Ninguno, sacalo" : `El de ${monthName(month)}`}</button>`,
    )}
    <p class="meta intro">Los meses anteriores quedan como están.</p>
    <button type="button" class="btn link" data-act="close">Cancelar</button>`);
}

export const actions = {
  add: () => edit(),
  edit: (button) => edit(find(button)),
  stop,
  stopAt(button) {
    const one = find(button);
    closeSheet();
    save(one, { untilMonth: button.dataset.month }, button.dataset.month < one.fromMonth ? `Sacaste ${one.detail}` : `${one.detail}: el último es el de ${monthName(button.dataset.month)}`, (stopped) => save(stopped, { untilMonth: one.untilMonth }));
  },
  bringBack(button) {
    const { payment, untilMonth, detail, categoryId, day, currency, amounts, ...one } = find(button);
    const now = monthOf(payment);
    // The months it was stopped are not to be paid: if there were some, it is a new one from now on.
    if (untilMonth >= addMonths(now, -1)) save(one, { untilMonth: null });
    else save(null, { detail, categoryId, day, payment, currency, fromMonth: now, cents: amounts.at(-1).cents });
  },
};
