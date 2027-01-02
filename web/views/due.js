// Vence: what he has to pay this month and the next ones, by date, and the statement of each card (VIEW-05, VIEW-09, CRED-05,
// CRED-06, CRED-08). The numbers come from rules/credit.js.

import { addMonths, comingMonths, paymentsIn } from "../rules/credit.js";
import { nameMonth, periodOf } from "../rules/month.js";
import { readFigures } from "../rules/phrase.js";
import { capital, figures, money, monthName, shortDay, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, notice, openSheet, render, show, toast } from "../shell.js";
import { cardOf, categoryOf, data, openMonth, personOf, savePayment, setCharges, spanOf, startedMonths } from "../store.js";
import * as cards from "./cards.js";
import { payBack } from "./debts.js";
import { bar, dot, figure, orNothing } from "./pieces.js";

export const key = "due";
export const title = () => "Vence";

const MONTHS_AHEAD = 5;
/** The first day of the month he chose; null is always the current one. */
let chosen = null;

/** The one he is in and the ones that already ended, from newest to oldest; before the first one, the calendar month (BUD-09). */
const started = () => {
  const span = openMonth() ? null : periodOf(today(), []);
  return span ? [{ startsOn: span.from, name: today().slice(0, 7), payments: inFirst(span) }] : startedMonths().map((one) => ({ startsOn: one.startedOn, name: nameMonth(one.startedOn), payments: paymentsIn(data.payments, spanOf(one)) }));
};
/** Without a month to pass them to, what is late is still to pay. */
const inFirst = ({ from, to }) => data.payments.filter((one) => (one.dueOn && one.dueOn < from && !one.paidOn) || paymentsIn([one], { from, to, months: [] }).length);
const coming = () => comingMonths(data.payments, { startedOn: openMonth()?.startedOn ?? `${today().slice(0, 7)}-01`, months: startedMonths(), today: today(), count: MONTHS_AHEAD });
const shown = () => [...started(), ...coming()].find(({ startsOn }) => startsOn === chosen) ?? started()[0];

export const corner = () => html`<select id="month" aria-label="Mes">${[...coming().reverse(), ...started()].map(
  ({ startsOn, name }) => html`<option value="${startsOn}" ${startsOn === shown().startsOn && "selected"}>${capital(monthName(name))} ${name.slice(0, 4)}</option>`,
)}</select>`;

const choose = (startsOn) => {
  chosen = startsOn === started()[0].startsOn ? null : startsOn;
  render();
};
export function onChange(target) {
  if (target.id !== "month") return;
  target.blur();
  choose(target.value);
}

const total = (payments) => payments.reduce((sum, { pesosCents }) => sum + pesosCents, 0);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export function view() {
  const { name, payments } = shown();
  const left = payments.filter(({ paidOn }) => !paidOn);
  const paid = payments.length - left.length;
  const what = !payments.length ? `Nada para pagar en ${monthName(name)}` : !left.length ? `Pagaste todo lo de ${monthName(name)}` : `${left.length === 1 ? "Falta 1 pago" : `Faltan ${left.length} pagos`} en ${monthName(name)}${paid ? `, ya hiciste ${paid}` : ""}`;
  const undated = data.cards.filter(({ archivedAt, dates }) => !archivedAt && !dates.length);
  return html`<div class="hero">
      <div class="big">${money(total(left))}</div>
      <span class="meta">${what}.</span>
      ${payments.length > 0 && html`<div class="figures">${figure(total(payments) - total(left), "ya pagaste")}${figure(total(payments.filter(({ cardId }) => cardId)), "en tarjetas")}</div>`}
    </div>
    ${undated.length > 0 && html`<div class="note warn"><p>Lo que comprás con ${undated.map((card) => card.name).join(" y ")} no aparece: falta cuándo cierra y cuándo vence.</p><button class="btn link" data-act="cards">Completar</button></div>`}
    <ul class="list" id="payments">${orNothing(payments.map(row), "Acá aparecen los resúmenes de tus tarjetas, los gastos recurrentes y lo que debés con fecha.")}</ul>
    ${ahead()}`;
}

function ahead() {
  const months = coming();
  const max = Math.max(1, ...months.map(({ pesosCents }) => pesosCents));
  return html`<h2 class="sec">Los próximos meses</h2>
    <p class="meta">Lo que ya está comprometido hoy: compras, cuotas, gastos recurrentes y lo que debés con fecha.</p>
    <ul class="list" id="ahead">${months.map(({ startsOn, name, pesosCents }) => html`<li><button class="planned" data-act="month" data-month="${startsOn}">
      <span class="between"><b>${capital(monthName(name))}</b><b class="num">${money(pesosCents)}</b></span>${bar({ color: "var(--text)", spent: pesosCents, max })}</button></li>`)}</ul>`;
}

// ---------- a payment ----------

/** What he owes, if it is a debt with a date (DEBT-05). */
export const owedIn = ({ debtId }) => data.owed.find(({ from, id }) => from === "debt" && id === debtId);
/** Of a debt or of somebody else's card, who gets the money (DEBT-05, CRED-12). */
export function nameOf(payment) {
  const { cardId, recurringId, debtId, currency } = payment;
  if (debtId) return `Pagarle a ${personOf(owedIn(payment)?.personId)?.name ?? "alguien"}`;
  if (recurringId) return data.recurring.find(({ id }) => id === recurringId)?.detail ?? "Gasto recurrente";
  const { name, owner } = cardOf(cardId) ?? {};
  const base = owner ? `Pagarle a ${owner}, ${name}` : name;
  return currency === "USD" ? `${base}, dólares` : base;
}
const idOf = ({ cardId, recurringId, debtId, month, currency }) => [cardId, recurringId, debtId, month, currency].join("|");
const find = ({ dataset }) => data.payments.find((one) => idOf(one) === dataset.id);
const before = ({ cardId, currency, month }) => cardId && data.payments.find((one) => one.cardId === cardId && one.currency === currency && one.month === addMonths(month, -1));

function row(one) {
  const { cardId, debtId, currency, dueOn, paidOn, closesOn, cents, pesosCents, lines, mark } = one;
  const bought = lines.filter(({ kind }) => kind !== "charges").length;
  const previous = before(one);
  const about = [
    cardId && plural(bought, "compra", "compras"),
    debtId && lines[0].detail,
    currency === "USD" && `${money(cents, "USD")} ${paidOn ? "te costaron eso" : "al dólar de hoy"}`,
    previous && `el anterior fue ${money(previous.pesosCents)}`,
    !paidOn && closesOn >= today() && `cierra el ${shortDay(closesOn)}, puede crecer`,
  ].filter(Boolean);
  const id = idOf(one);
  return html`<li class="day">
    <div>${dueOn ? html`${Number(dueOn.slice(8))}<small>${monthName(dueOn).slice(0, 3)}</small>` : html`<small>sin fecha</small>`}</div>
    <div class="payment">
      <div class="between"><b>${nameOf(one)}</b><b class="num">${money(pesosCents)}</b></div>
      <span class="between meta"><span>${capital(about.join(" · "))}</span>${status(one)}</span>
      <div class="row">${mark ? html`<button class="btn link" data-act="unpay" data-id="${id}">Deshacer el pago</button>` : html`<button class="btn" data-act="pay" data-id="${id}">Ya pagué</button>`}
        ${cardId && html`<button class="btn link" data-act="statement" data-id="${id}">Ver resumen</button>`}</div>
    </div>
  </li>`;
}

function status({ dueOn, paidOn }) {
  if (paidOn) return html`<b class="pill good">Pagado el ${shortDay(paidOn)}</b>`;
  if (!dueOn) return "";
  const days = Math.round((Date.parse(dueOn) - Date.parse(today())) / 86_400_000);
  if (days < 0) return html`<b class="pill bad">Vencido</b>`;
  if (days <= 1) return html`<b class="pill warn">Vence ${days ? "mañana" : "hoy"}</b>`;
  return html`<span class="num">en ${days} días</span>`;
}

const buttons = (text) => html`<p class="pill bad" data-error hidden></p>
  <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">${text}</button></div>`;

/** Today's date is already there (CRED-08). He says what it cost if it is in dollars, or if it was not the usual (CRED-04, CRED-17). */
function pay(button) {
  const one = find(button);
  if (one.debtId) return payBack([owedIn(one)], one.debtId);
  const { cardId, recurringId, month, currency, cents, estimatedCents } = one;
  const isDollars = currency === "USD";
  openSheet(
    html`<h2>${nameOf(one)}</h2>
      ${isDollars && html`<label>¿Cuántos pesos te costaron los ${money(cents, "USD")}?<input name="cents" inputmode="decimal" autocomplete="off" value="${figures(estimatedCents)}" /></label>
        <p class="meta">Reemplaza al estimado en sus categorías. No cargues aparte la compra de los dólares, porque contaría dos veces.</p>`}
      ${recurringId && !isDollars && html`<label>¿Cuánto fue?<input name="cents" inputmode="decimal" autocomplete="off" value="${figures(estimatedCents)}" /></label>
        <p class="meta">Si cambió, cambia solo este mes.</p>`}
      ${cardId && !isDollars && html`<p>Son <b class="num">${money(estimatedCents)}</b>.</p>`}
      <label>¿Cuándo lo pagaste?<input name="day" type="date" value="${today()}" max="${today()}" /></label>
      ${buttons("Marcar como pagado")}`,
    (_, form) => {
      const paidOn = form.get("day");
      const cost = form.has("cents") ? readFigures(form.get("cents")) : estimatedCents;
      if (!cost) return "Poné cuánto fue.";
      if (!paidOn || paidOn > today()) return "El día tiene que ser hasta hoy.";
      const pesosCents = isDollars || cost !== estimatedCents ? cost : null;
      save("POST", "/api/payments", { id: crypto.randomUUID(), cardId, recurringId, month, currency, paidOn, pesosCents }, "Marcado como pagado", ({ id, version }) =>
        save("PATCH", `/api/payments/${id}`, { version, discarded: true }),
      );
      return null;
    },
  );
}

const save = (method, path, body, text, undo) =>
  attempt(async () => {
    const { ok, current } = await savePayment(method, path, body);
    render({ keepScroll: true });
    if (!ok) notice("Ese pago cambió en otro lado. Así está ahora.");
    else if (text) toast(text, undo && (() => undo(current)));
  });

// ---------- the statement of a card (CRED-06) ----------

function statement(button) {
  const { cardId, month } = find(button);
  const both = data.payments.filter((one) => one.cardId === cardId && one.month === month);
  const [pesos, dollars] = ["ARS", "USD"].map((currency) => both.find((one) => one.currency === currency));
  const lines = both.flatMap(({ currency, lines: its }) => its.map((line) => ({ ...line, currency })));
  const bought = lines.filter(({ kind }) => kind !== "charges");
  const charges = lines.find(({ kind }) => kind === "charges")?.cents ?? 0;
  const previous = pesos && before(pesos);
  openSheet(
    html`<h2>${cardOf(cardId).name}, ${both[0].closesOn >= today() ? "cierra" : "cerró"} el ${shortDay(both[0].closesOn)}</h2>
      <p class="num"><b>${money(pesos?.cents ?? 0)}</b> en pesos${dollars && html` y <b>${money(dollars.cents, "USD")}</b>`}.${previous && html` <span class="meta">El anterior fue ${money(previous.cents)}.</span>`}</p>
      <label>Impuestos y cargos<input name="charges" inputmode="decimal" autocomplete="off" placeholder="Copialos del resumen" value="${charges > 0 && figures(charges)}" /></label>
      <h2>${plural(bought.length, "compra", "compras")}</h2>
      <ul class="list" id="bought">${bought.map((line) => html`<li class="item"><span><span class="cat">${dot(categoryOf(line.categoryId))}<span>${line.detail ?? "Sin detalle"}</span></span>
        <span class="meta">${[line.date ? shortDay(line.date) : "Todos los meses", categoryOf(line.categoryId)?.name ?? "Sin categoría", line.of > 1 && `cuota ${line.number} de ${line.of}`].filter(Boolean).join(" · ")}</span></span>
        <b class="num">${money(line.cents, line.currency)}</b></li>`)}</ul>
      ${buttons("Guardar")}`,
    (text) => {
      const cents = text.trim() ? readFigures(text) : 0;
      if (cents === null && !/^0+$/.test(text.trim())) return "Fijate, ese monto no lo entiendo.";
      if ((cents ?? 0) !== charges)
        attempt(async () => {
          await setCharges(cardId, month, cents ?? 0);
          render({ keepScroll: true });
          toast(cents ? `Cargos: ${money(cents)}` : "Sin cargos");
        });
      return null;
    },
  );
}

export const actions = {
  pay,
  unpay(button) {
    const { mark } = find(button);
    save("PATCH", `/api/payments/${mark.id}`, { version: mark.version, discarded: true });
  },
  statement,
  month: ({ dataset }) => choose(dataset.month),
  cards: () => show(cards),
};
