// The instalments of what he bought before Guita, loaded once (CRED-14).

import { addMonths, statementIn, statementOf } from "../rules/credit.js";
import { readFigures } from "../rules/phrase.js";
import { shortDay, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, openSheet, render, toast } from "../shell.js";
import { add, change, data, send } from "../store.js";
import { categoryOptions } from "./recurring.js";

const withDates = () => data.cards.filter(({ archivedAt, dates }) => !archivedAt && dates.length);

export const button = () => withDates().length > 0 && html`<button class="btn wide" data-act="earlier">Cargar cuotas de antes</button>`;

/** The statements that are not due yet, the next one first. */
function statements({ dates }) {
  const open = statementOf(today(), dates).month;
  return [-1, 0, 1].map((count) => statementIn(addMonths(open, count), dates)).filter(({ dueOn }) => dueOn >= today());
}

export function openForm() {
  openSheet(
    html`<h2>Cuotas de antes</h2>
      <p class="meta">De algo que compraste antes de usar la app. Lo cargás una sola vez.</p>
      <label>¿Qué compraste?<input name="detail" maxlength="200" autocomplete="off" placeholder="Heladera" /></label>
      <div class="two"><label>¿Cuánto es cada cuota?<input name="cents" inputmode="decimal" autocomplete="off" placeholder="0" /></label>
        <label>¿Cuántas te faltan?<input name="count" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="0" /></label></div>
      <label>Categoría<select name="categoryId"><option value="">Elegí una</option>${categoryOptions()}</select></label>
      <label>¿Cuándo pagás la próxima?<select name="statement">${withDates().flatMap((card) =>
        statements(card).map(({ month, dueOn }) => html`<option value="${card.id}|${month}">${card.name}, el ${shortDay(dueOn)}</option>`),
      )}</select></label>
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Guardar</button></div>`,
    (_, form) => {
      const detail = form.get("detail").trim();
      const cents = readFigures(form.get("cents"));
      const count = form.get("count").trim();
      if (!detail) return "Poné qué compraste.";
      if (!cents) return "Poné cuánto es cada cuota.";
      if (!/^[1-9]\d?$/.test(count)) return "Poné cuántas cuotas te faltan.";
      if (!form.get("categoryId")) return "Elegí una categoría.";
      const [cardId, fromMonth] = form.get("statement").split("|");
      const { id } = add({
        ...{ phrase: "", kind: "expense", detail, categoryId: form.get("categoryId"), date: today(), fromMonth },
        ...{ amount: { cents: cents * Number(count), currency: "ARS" }, payment: { method: "card", cardId }, installments: Number(count) },
      });
      const sent = attempt(async () => {
        await send();
        render({ keepScroll: true });
      });
      toast("Guardado", () => attempt(async () => {
        await sent;
        await change(id, 1, { discarded: true });
        render({ keepScroll: true });
      }));
      return null;
    },
  );
}
