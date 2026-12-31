// Descartados: the expenses that no longer count, and how to bring them back (MOV-02).

import { dayName, money, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, notice, render, toast } from "../shell.js";
import { categoryOf, change, readDiscarded } from "../store.js";
import { backToMore, dot, notOnPhone, orNothing } from "./pieces.js";

export const key = "discarded";
export const title = () => "Descartados";

/** Null until the server says: they are not kept on the phone. */
let expenses = null;

export async function load() {
  expenses = await readDiscarded();
}

export const view = () => html`${backToMore}
  ${expenses ? html`<ul class="list" id="discarded">${orNothing(expenses.map(row), "No descartaste nada.")}</ul>` : notOnPhone("Los descartados")}`;

function row({ id, detail, phrase, categoryId, date, amount }) {
  const category = categoryOf(categoryId);
  const about = [category?.name, dayName(date, today()), amount && money(amount.cents, amount.currency)].filter(Boolean);
  return html`<li class="item">
    <span><span class="cat">${dot(category)}<span>${detail || `“${phrase}”`}</span></span><span class="meta">${about.join(" · ")}</span></span>
    <button class="btn link" data-act="restore" data-id="${id}">Restaurar</button>
  </li>`;
}

export const actions = {
  restore: (button) =>
    attempt(async () => {
      const expense = expenses.find(({ id }) => id === button.dataset.id);
      if (!expense) return;
      const { ok, current } = await change(expense.id, expense.version, { discarded: false });
      expenses = expenses.filter(({ id }) => id !== expense.id);
      if (!ok && current.discardedAt) expenses.unshift(current);
      render({ keepScroll: true });
      if (ok) toast("Restaurado");
      else notice("Ese gasto cambió en otro lado. Así está ahora.");
    }),
};
