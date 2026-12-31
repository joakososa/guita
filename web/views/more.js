// Más: what he does not use every day. Each one is a screen, with the way back here.

import { html } from "../lib/html.js";
import { show } from "../shell.js";
import * as discarded from "./discarded.js";

export const key = "more";
export const title = () => "Más";

const SCREENS = [{ screen: discarded, about: "Los gastos que sacaste, para restaurarlos" }];

export const view = () => html`<ul class="list">${SCREENS.map(({ screen, about }) => html`<li>
  <button class="item" data-act="go" data-key="${screen.key}"><span><b>${screen.title()}</b><span class="meta">${about}</span></span><span class="meta" aria-hidden="true">›</span></button>
</li>`)}</ul>`;

export const actions = {
  go: (button) => show(SCREENS.find(({ screen }) => screen.key === button.dataset.key).screen),
};
