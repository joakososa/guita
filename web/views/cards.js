// Tarjetas y reglas: his cards (CARD-01) with their dates and whose they are (CRED-02, CRED-12), and his rules for buying with
// them (CRED-07, CRED-18).

import { addMonths, installmentsDue, statementOf } from "../rules/credit.js";
import { normalize } from "../rules/learned.js";
import { readFigures } from "../rules/phrase.js";
import { capital, figures, money, monthName, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, notice, render } from "../shell.js";
import { data, saveRules } from "../store.js";
import { actionsOf, archiveButton, archivedOnes, openEditor, save, takenBy } from "./lists.js";
import * as earlier from "./earlier.js";
import { backToMore, bar } from "./pieces.js";

export const key = "cards";
export const title = () => "Tarjetas y reglas";

const MONTHS_SHOWN = 5;

const nameOf = ({ name }) => html`<span>${name}</span>`;

function aboutDates({ dates, owner }) {
  const now = dates.at(-1);
  if (!now) return html`<span class="meta"><b class="pill warn">Falta cuándo cierra y cuándo vence.</b> Hasta que lo pongas, sus compras no cuentan.</span>`;
  return html`<span class="meta">Cierra el ${now.closingDay} y vence el ${now.dueDay}.${now.dollarsDay && ` Los dólares, el ${now.dollarsDay}.`}${owner && ` Es de ${owner}.`}</span>`;
}

export const view = () => html`${backToMore}
  <ul class="list" id="cards">${data.cards
    .filter(({ archivedAt }) => !archivedAt)
    .map((card) => html`<li><button class="item" data-act="edit" data-id="${card.id}"><span><b>${card.name}</b>${aboutDates(card)}</span><span class="meta" aria-hidden="true">›</span></button></li>`)}</ul>
  <button class="btn wide" data-act="add">Agregar tarjeta</button>
  ${archivedOnes(data.cards.filter(({ archivedAt }) => archivedAt), nameOf)}
  ${data.rules && rules(data.rules)}`;

// ---------- a card ----------

const dayInput = (name, label, value, placeholder = "") =>
  html`<label>${label}<input name="${name}" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="${placeholder}" value="${value}" /></label>`;

/** From which statement the new days hold: the open one, the last one or the next one, but not before the last change (CRED-02). */
function fromField({ dates }) {
  const last = dates.at(-1);
  if (!last) return null;
  const now = statementOf(today(), dates).month;
  const months = [now, addMonths(now, 1), addMonths(now, -1)].filter((month) => month >= last.from);
  if (!months.length) months.push(last.from);
  return html`<label>Desde el resumen que cierra en<select name="from">${months.map((month) => html`<option value="${month}">${monthName(month)}</option>`)}</select></label>
    <p class="meta">Si cambiás los días, los resúmenes anteriores quedan como estaban.</p>`;
}

const edit = (item) => {
  const now = item?.dates.at(-1);
  openEditor({
    item,
    word: "tarjeta",
    fields: html`<div class="two">${dayInput("closing", "Día de cierre", now?.closingDay)}${dayInput("due", "Día de vencimiento", now?.dueDay)}</div>
      ${dayInput("dollars", "Día en que pagás los dólares", now?.dollarsDay, "Opcional. Si no, con los pesos")}
      ${item && fromField(item)}
      <label>¿De quién es?<input name="owner" maxlength="40" autocomplete="off" placeholder="Vacío si es tuya" value="${item?.owner}" /></label>`,
    below: item && archiveButton(item),
    submit(name, form) {
      const taken = data.cards.find((other) => other.id !== item?.id && normalize(other.name) === normalize(name));
      if (taken) return takenBy(taken);
      const days = readDays(form);
      if (days.wrong) return days.wrong;
      const isSame = now && days.dates && ["closingDay", "dueDay", "dollarsDay"].every((one) => days.dates[one] === now[one]);
      const dates = days.dates && !isSame ? { from: form.get("from") ?? today().slice(0, 7), ...days.dates } : undefined;
      if (now && !days.dates) return "Poné el día de cierre y el de vencimiento.";
      save("cards", item, { name, owner: form.get("owner").trim() || null, dates });
      return null;
    },
  });
};

/** @returns {{ dates?: { closingDay: number, dueDay: number, dollarsDay: number | null }, wrong?: string }} none if he left them empty */
function readDays(form) {
  const [closing, due, dollars] = ["closing", "due", "dollars"].map((name) => form.get(name).trim());
  if (!closing && !due && !dollars) return {};
  if (!closing || !due) return { wrong: "Poné el día de cierre y el de vencimiento." };
  if ([closing, due, dollars || "1"].some((day) => !/^\d+$/.test(day) || Number(day) < 1 || Number(day) > 31)) return { wrong: "Los días van del 1 al 31." };
  const [closingDay, dueDay] = [Number(closing), Number(due)];
  const dollarsDay = dollars ? Number(dollars) : null;
  const after = (day) => (day > closingDay ? day : day + 31);
  if (dollarsDay && after(dollarsDay) > after(dueDay)) return { wrong: "Los dólares se pagan antes que los pesos, o el mismo día." };
  return { dates: { closingDay, dueDay, dollarsDay } };
}

// ---------- his rules ----------

const ruleInput = (name, label, cents) =>
  html`<label>${label}<input data-rule="${name}" inputmode="decimal" autocomplete="off" placeholder="Sin límite" value="${cents !== null && figures(cents)}" /></label>`;
const ruleCheck = (name, label, isOn) => html`<label class="check"><input type="checkbox" data-rule="${name}" ${isOn && "checked"} />${label}</label>`;

const rules = ({ largeCents, limitCents, dollars, subscriptions }) => html`<h2 class="sec">Tope de cuotas</h2>
  <p class="meta">Lo máximo que querés pagar por mes, sumando las cuotas de todas las tarjetas. No bloquea nada: te avisa antes de guardar.</p>
  ${ruleInput("limitCents", "Tope por mes", limitCents)}
  ${installments(limitCents)}
  ${earlier.button()}
  <h2 class="sec">Con tarjeta, solo</h2>
  <p class="meta">Si una compra no es ninguna de estas, te aviso.</p>
  ${ruleInput("largeCents", "Compras grandes, desde", largeCents)}
  ${ruleCheck("dollars", "Compras en dólares", dollars)}
  ${ruleCheck("subscriptions", "Suscripciones", subscriptions)}`;

/** The instalments of each of the next months, next to his limit. */
function installments(limit) {
  const months = Array.from({ length: MONTHS_SHOWN }, (_, index) => addMonths(today().slice(0, 7), index)).map((month) => ({ month, cents: installmentsDue(data.payments, month) }));
  if (months.every(({ cents }) => !cents)) return html`<p class="meta">Todavía no tenés cuotas.</p>`;
  const max = Math.max(limit ?? 0, ...months.map(({ cents }) => cents));
  return html`<ul class="list" id="installments">${months.map(({ month, cents }) => {
    const over = limit !== null && cents > limit;
    return html`<li class="planned"><span class="between"><b>${capital(monthName(month))}</b><span class="num"><b>${money(cents)}</b>${over && html` <span class="pill bad">${money(cents - limit)} de más</span>`}</span></span>
      ${bar({ color: "var(--text)", spent: cents, plan: limit, max })}</li>`;
  })}</ul>`;
}

/** A rule he left empty does not warn (CRED-18). */
export function onChange(target) {
  const { rule } = target.dataset;
  if (!rule) return;
  const value = target.type === "checkbox" ? target.checked : readFigures(target.value) || null;
  attempt(async () => {
    const ok = await saveRules({ [rule]: value });
    render({ keepScroll: true });
    if (!ok) notice("Tus reglas cambiaron en otro lado. Así están ahora.");
  });
}

export const actions = {
  add: () => edit(null),
  earlier: earlier.openForm,
  edit: (button) => edit(data.cards.find(({ id }) => id === button.dataset.id)),
  ...actionsOf("cards"),
};
