// Más: what he does not use every day. Each one is a screen, with the way back here.

import { html } from "../lib/html.js";
import { show } from "../shell.js";
import * as cards from "./cards.js";
import * as categories from "./categories.js";
import * as debts from "./debts.js";
import * as discarded from "./discarded.js";
import * as downloads from "./downloads.js";
import * as learned from "./learned.js";
import * as recurring from "./recurring.js";

export const key = "more";
export const title = () => "Más";

const SCREENS = [
  { screen: debts, about: "Lo que te deben y lo que debés" },
  { screen: categories, about: "Sub-categorías, colores y palabras clave" },
  { screen: cards, about: "Cierres, vencimientos y tope de cuotas" },
  { screen: recurring, about: "Lo que se repite todos los meses" },
  { screen: learned, about: "En qué categoría pone cada cosa" },
  { screen: discarded, about: "Los gastos que sacaste, para restaurarlos" },
];

export const view = () => html`<ul class="list">${SCREENS.map(({ screen, about }) => html`<li>
    <button class="item" data-act="go" data-key="${screen.key}"><span><b>${screen.title()}</b><span class="meta">${about}</span></span><span class="meta" aria-hidden="true">›</span></button>
  </li>`)}</ul>
  ${downloads.section()}`;

export const actions = {
  go: (button) => show(SCREENS.find(({ screen }) => screen.key === button.dataset.key).screen),
  ...downloads.actions,
};
