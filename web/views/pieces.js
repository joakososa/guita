// What several screens draw the same way.

import { missingOf } from "../rules/expense.js";
import { groupPaceOf } from "../rules/month.js";
import { money, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { cardOf, categoryOf, data } from "../store.js";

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
/** What was spent of what was planned, striped what he still has to pay, in red what goes over, and a line where it should be
 * (docs/design.md). The text next to it says the same. */
export function bar({ color, spent, committed = 0, plan = null, at = null, max = Math.max(spent + committed, plan ?? 0, at ?? 0, 1) }) {
  const part = (cents) => `${(Math.max(0, cents) / max) * 100}%`;
  const all = spent + committed;
  const inside = plan === null ? all : Math.min(all, plan);
  const solid = Math.min(spent, inside);
  return html`<span class="bar" style="--c:${color ?? "#8a8d91"}" aria-hidden="true"><i class="${solid === max && "full"}" style="width:${part(solid)}"></i>${
    inside > solid && html`<i class="due" style="left:${part(solid)};width:${part(inside - solid)}"></i>`
  }${all > inside && html`<i class="over" style="left:${part(inside)};width:${part(all - inside)}"></i>`}${at !== null && html`<u style="left:${part(at)}"></u>`}</span>`;
}
/** Of the cards and what repeats, what he did not pay yet (BUD-22). */
export const toPay = (committed) => committed > 0 && `, y ${money(committed)} a pagar`;
/**
 * A category or a sub-category in the budget: how much is left, its bar, and whether he is going fast (VIEW-04, BUD-05).
 * Touching it does `act`. Without `startedOn` the month ended, and there is no pace.
 */
export function lineRow(line, { name, color, startedOn, act }) {
  const { categoryId, spent, committed, original, adjusted, available, reason } = line;
  const { expected, fast } = startedOn ? groupPaceOf({ inside: [], ...line }, { startedOn, today: today(), categories: data.categories }) : { expected: null, fast: false };
  const left = available === null ? html`<span class="meta">sin estimado</span>` : available < 0 ? html`<span class="pill bad num">te pasaste ${money(-available)}</span>` : html`<span class="num">${startedOn ? "quedan" : "sobraron"} <b>${money(available)}</b></span>`;
  return html`<li><button class="planned" ${act ? html`data-act="${act}"` : "disabled"} data-id="${categoryId}">
    <span class="between"><b>${name}</b>${left}</span>
    ${bar({ color, spent, committed, plan: adjusted, at: expected })}
    <span class="between meta"><span class="num">${adjusted === null ? money(spent) : `${money(spent)} de ${money(adjusted)}`}${toPay(committed)}${original !== null && original !== adjusted && `, plan original ${money(original)}`}</span>${
      fast && available >= 0 && html`<b class="pill warn">vas rápido</b>`
    }</span>${reason && html`<span class="meta">${reason}</span>`}
  </button></li>`;
}
export const figure = (cents, label) => html`<div><b class="num">${money(cents)}</b> ${label}</div>`;
export const paidWith = ({ method, cardId }) => (method === "card" && cardOf(cardId)?.name) || PAYMENTS[method];
export const unsent = (expense) =>
  expense.unsent && html` · <b class="pill ${expense.error ? "bad" : "warn"}">${expense.error ? "no se pudo enviar" : "sin enviar"}</b>`;

/** A saved expense in a list, complete or not. Touching it opens it: the screen has the action `change`. */
export function row(expense) {
  const category = categoryOf(expense.categoryId);
  const { detail, phrase, amount, pesosCents, payment, installments } = expense;
  const isComplete = missingOf(expense).length === 0;
  const own = (amount?.cents ?? 0) - (expense.shares ?? []).reduce((sum, { cents }) => sum + cents, 0);
  return html`<li><button class="item" data-act="change" data-id="${expense.id}">
    <span><span class="cat">${dot(category)}<span>${detail || `“${phrase}”`}</span></span>
      <span class="meta">${category && `${category.name} · `}${paidWith(payment)}${installments > 1 && ` · ${installments} cuotas`}${own !== 0 && own !== amount?.cents && amount && ` · lo tuyo, ${money(own, amount.currency)}`}${
        !isComplete && html` · <b class="pill warn">a completar</b>`
      }${unsent(expense)}</span></span>
    <span class="num b right">${amount && money(amount.cents, amount.currency)}${amount?.currency === "USD" && pesosCents !== null && html`<span class="meta">${money(pesosCents)}</span>`}</span>
  </button></li>`;
}
