// What several screens draw the same way.

import { missingOf } from "../rules/expense.js";
import { money } from "../lib/format.js";
import { html } from "../lib/html.js";
import { cardOf, categoryOf } from "../store.js";

export const PAYMENTS = { account: "Mercado Pago", cash: "Efectivo", card: "Con tarjeta" };

export const backToMore = html`<button class="btn link back" data-act="more">‹ Volver a Más</button>`;
/** What is only on the server has not arrived: it is not shown as if there were nothing. */
export const notOnPhone = (what) =>
  html`<p class="meta" id="unknown">${what} no están en el teléfono. ${navigator.onLine ? "Los estoy trayendo…" : "Se ven cuando vuelva la conexión."}</p>`;
export const orNothing = (rows, text) => (rows.length ? rows : html`<li class="item meta">${text}</li>`);
export const dot = (category) => html`<span class="dot" style="--c:${category?.color ?? "#8a8d91"}"></span>`;
/** "Salidas › Amigos" (CAT-07). */
export const named = (category) => {
  const parent = categoryOf(category?.parentId);
  return html`<span class="cat">${dot(category)}<span>${parent && html`<span class="meta">${parent.name} ›</span> `}${category?.name}</span></span>`;
};
export const paidWith = ({ method, cardId }) => (method === "card" && cardOf(cardId)?.name) || PAYMENTS[method];
export const unsent = (expense) =>
  expense.unsent && html` · <b class="pill ${expense.error ? "bad" : "warn"}">${expense.error ? "no se pudo enviar" : "sin enviar"}</b>`;

/** A saved expense in a list, complete or not. Touching it opens it: the screen has the action `change`. */
export function row(expense) {
  const category = categoryOf(expense.categoryId);
  const { detail, phrase, amount, pesosCents, payment, installments } = expense;
  const isComplete = missingOf(expense).length === 0;
  return html`<li><button class="item" data-act="change" data-id="${expense.id}">
    <span><span class="cat">${dot(category)}<span>${detail || `“${phrase}”`}</span></span>
      <span class="meta">${category && `${category.name} · `}${paidWith(payment)}${installments > 1 && ` · ${installments} cuotas`}${
        !isComplete && html` · <b class="pill warn">a completar</b>`
      }${unsent(expense)}</span></span>
    <span class="num b right">${amount && money(amount.cents, amount.currency)}${amount?.currency === "USD" && pesosCents !== null && html`<span class="meta">${money(pesosCents)}</span>`}</span>
  </button></li>`;
}
