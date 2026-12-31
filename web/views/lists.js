// What Categorías and Tarjetas share: a list of names to add to, change, archive and bring back (CAT-03 to CAT-05,
// CARD-01). Each screen says what else its things have.

import { normalize } from "../rules/learned.js";
import { html } from "../lib/html.js";
import { attempt, closeSheet, notice, openSheet, render, toast } from "../shell.js";
import { data, saveItem } from "../store.js";

export const takenBy = ({ name, archivedAt }) => `Ya tenés “${name}”${archivedAt ? ", archivada: la podés volver a usar" : ""}.`;

/** The form to add or change one. `submit` gets the name and the form, and says what is wrong, if anything. */
export function openEditor({ item, word, fields, below, submit }) {
  openSheet(
    html`<h2>${item ? `Cambiar ${word}` : `Agregar ${word}`}</h2>
      <input aria-label="Nombre" name="name" maxlength="40" autocomplete="off" placeholder="Nombre" value="${item?.name}" />
      ${fields}
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Listo</button></div>
      ${below}`,
    (text, form) => (normalize(text) ? submit(text.trim(), form) : "Ponele un nombre."),
  );
}

export const archiveButton = ({ id }) => html`<button type="button" class="btn link discard" data-act="archive" data-id="${id}">Archivar</button>`;

/** The archived ones. `about` says something else of each one. */
export const archivedOnes = (archived, nameOf, about = () => null) =>
  archived.length > 0 && html`<h2 class="sec">Archivadas</h2>
    <p class="meta">No aparecen al cargar. Sus gastos las conservan.</p>
    <ul class="list" id="archived">${archived.map(
      (item) => html`<li class="item"><span>${nameOf(item)}${about(item)}</span><button class="btn link" data-act="bringBack" data-id="${item.id}">Volver a usar</button></li>`,
    )}</ul>`;

/** Saves, draws the screen again and, if it could not be, says why. */
export const save = (list, item, changes, done) =>
  attempt(async () => {
    const { ok, current } = await saveItem(list, item, changes);
    render({ keepScroll: true });
    if (ok) return done?.(current);
    if (current.id === item?.id) return notice(`“${current.name}” cambió en otro lado. Así está ahora.`);
    notice(changes.name && normalize(current.name) === normalize(changes.name) ? takenBy(current) : `“${current.name}” ya tiene una de esas palabras clave.`);
  });

export const actionsOf = (list) => {
  const find = (button) => data[list].find(({ id }) => id === button.dataset.id);
  return {
    archive(button) {
      closeSheet();
      save(list, find(button), { archived: true }, (archived) => toast("Archivada", () => save(list, archived, { archived: false })));
    },
    bringBack: (button) => save(list, find(button), { archived: false }),
  };
};
