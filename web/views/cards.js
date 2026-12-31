// Tarjetas: the names of his cards (CARD-01).

import { normalize } from "../rules/learned.js";
import { html } from "../lib/html.js";
import { data } from "../store.js";
import { actionsOf, archiveButton, archivedOnes, openEditor, save, takenBy } from "./lists.js";
import { backToMore } from "./pieces.js";

export const key = "cards";
export const title = () => "Tarjetas";

const nameOf = ({ name }) => html`<span>${name}</span>`;

export const view = () => html`${backToMore}
  <p class="meta">Con estos nombres la app reconoce con cuál pagaste. El cierre y el vencimiento llegan más adelante.</p>
  <ul class="list" id="cards">${data.cards
    .filter(({ archivedAt }) => !archivedAt)
    .map((card) => html`<li><button class="item" data-act="edit" data-id="${card.id}">${nameOf(card)}<span class="meta" aria-hidden="true">›</span></button></li>`)}</ul>
  <button class="btn wide" data-act="add">Agregar tarjeta</button>
  ${archivedOnes(data.cards.filter(({ archivedAt }) => archivedAt), nameOf)}`;

const edit = (item) =>
  openEditor({
    item,
    word: "tarjeta",
    below: item && archiveButton(item),
    submit(name) {
      const taken = data.cards.find((other) => other.id !== item?.id && normalize(other.name) === normalize(name));
      if (taken) return takenBy(taken);
      save("cards", item, { name });
      return null;
    },
  });

export const actions = {
  add: () => edit(null),
  edit: (button) => edit(data.cards.find(({ id }) => id === button.dataset.id)),
  ...actionsOf("cards"),
};
