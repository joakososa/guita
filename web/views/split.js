// Splitting an expense: what each person owes him of it (EXP-05, PHR-14). A sheet over Cargar.

import { installmentsOf } from "../rules/credit.js";
import { normalize } from "../rules/learned.js";
import { readFigures } from "../rules/phrase.js";
import { figures, money } from "../lib/format.js";
import { html, put } from "../lib/html.js";
import { openSheet } from "../shell.js";
import { data, personOf } from "../store.js";

export const nameOf = ({ personId, person }) => person ?? personOf(personId)?.name ?? "Alguien";
/** "Juan $20.000 y Caro $20.000" */
export const listOf = (shares, currency) =>
  shares.map((share) => `${nameOf(share)} ${money(share.cents, currency)}`).join(", ").replace(/, ([^,]*)$/, " y $1");

/** The amount of the expense on the sheet. */
let amount;

const row = (share) => html`<div class="two part">
  <input name="person" aria-label="Persona" maxlength="40" autocomplete="off" list="people" placeholder="Nombre" value="${share && nameOf(share)}" />
  <input name="part" aria-label="Cuánto te debe" inputmode="decimal" autocomplete="off" placeholder="0" value="${share && figures(share.cents)}" />
</div>`;

/** `done` gets the new parts; none if he left it empty. */
export function open(expense, done) {
  ({ amount } = expense);
  const { shares } = expense;
  openSheet(
    html`<h2>Dividir ${money(amount.cents, amount.currency)}</h2>
      <p class="meta">¿Quién te debe una parte? Si no te la debe nadie, dejalo vacío.</p>
      <datalist id="people">${data.people.map(({ name }) => html`<option value="${name}"></option>`)}</datalist>
      <div id="split">${shares.length ? shares.map(row) : row()}</div>
      <div class="row"><button type="button" class="btn" data-act="addPerson">Agregar persona</button><button type="button" class="btn" data-act="equalParts">Partes iguales</button></div>
      <p id="own" class="intro">${own(shares.map(({ cents }) => cents))}</p>
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Listo</button></div>`,
    (_, form) => {
      const parts = form.getAll("part");
      const all = form.getAll("person").map((text, index) => ({ person: text.trim(), cents: readFigures(parts[index]) ?? 0 })).filter(({ person, cents }) => person || cents);
      const unnamed = all.find(({ person }) => !normalize(person));
      const unsaid = all.find(({ cents }) => !cents);
      if (unnamed) return `Poné quién te debe ${money(unnamed.cents, amount.currency)}.`;
      if (unsaid) return `Poné cuánto te debe ${unsaid.person}.`;
      if (new Set(all.map(({ person }) => normalize(person))).size < all.length) return "Hay una persona dos veces.";
      if (left(all.map(({ cents }) => cents)) < 0) return "Las partes suman más que el gasto.";
      done(all.map((one) => ({ ...one, settles: false, debtId: null })));
      return null;
    },
  );
}

const left = (parts) => amount.cents - parts.reduce((sum, cents) => sum + cents, 0);
const own = (parts) => (left(parts) < 0 ? html`<b class="pill bad">Las partes suman más que el gasto</b>` : html`Lo tuyo: <b class="num">${money(left(parts), amount.currency)}</b>`);

const fields = (name) => [...document.querySelectorAll(`#split [name="${name}"]`)];
const count = () => put(document.querySelector("#own"), own(fields("part").map(({ value }) => readFigures(value) ?? 0)));

/** @returns {boolean} whether it was something of this sheet */
export function onInput(target) {
  const isHere = !!target.closest("#split");
  if (isHere) count();
  return isHere;
}

export const actions = {
  addPerson() {
    const holder = document.createElement("div");
    put(holder, row());
    document.querySelector("#split").append(...holder.children);
    fields("person").at(-1).focus();
  },
  /** He is one more (PHR-14). */
  equalParts() {
    const parts = fields("part");
    const [, ...each] = installmentsOf(amount.cents, parts.length + 1);
    parts.forEach((input, index) => (input.value = figures(each[index])));
    count();
  },
};
