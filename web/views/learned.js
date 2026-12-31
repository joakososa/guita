// Lo que aprendió la app: everything, to search in it and to make it forget (LRN-04).

import { normalize } from "../rules/learned.js";
import { html, put } from "../lib/html.js";
import { attempt, render, toast } from "../shell.js";
import { categoryOf, forget, readLearned } from "../store.js";
import { backToMore, notOnPhone, orNothing } from "./pieces.js";

export const key = "learned";
export const title = () => "Lo que aprendió";

/** It can grow a lot: the rest is found by searching. */
const MAX_ROWS = 60;

let learned = null;
let search = "";

export async function load() {
  learned = await readLearned();
}

export const view = () => html`${backToMore}
  <p class="meta">Cuando elegís la categoría de un gasto, la app la recuerda para la próxima. Si aprendió algo mal, hacé que lo olvide.</p>
  ${learned ? html`${learned.length > 0 && html`<input type="search" id="search" aria-label="Buscar" placeholder="Buscar" autocomplete="off" value="${search}" />`}
    <div id="found">${found()}</div>` : notOnPhone("Lo que aprendió")}`;

function found() {
  const wanted = normalize(search);
  const matching = learned.filter(({ text, categoryId }) => `${text} ${normalize(categoryOf(categoryId)?.name ?? "")}`.includes(wanted));
  return html`<ul class="list" id="learned">${orNothing(matching.slice(0, MAX_ROWS).map(row), wanted ? "Nada con eso." : "Todavía nada.")}</ul>
    ${matching.length > MAX_ROWS && html`<p class="meta">Hay ${matching.length - MAX_ROWS} más. Buscá para encontrarlas.</p>`}`;
}

function row({ id, kind, text, categoryId, ambiguous }) {
  const where = ambiguous ? "Fue a más de una categoría: sola no alcanza" : `Va a ${categoryOf(categoryId)?.name}`;
  return html`<li class="item"><span>“${text}”<span class="meta">${where} · ${kind === "phrase" ? "el detalle entero" : "la palabra"}</span></span>
    <button class="btn link" data-act="forget" data-id="${id}">Olvidar</button></li>`;
}

export function onInput(target) {
  if (target.id !== "search") return;
  search = target.value;
  put(document.querySelector("#found"), found());
}

export const actions = {
  forget: (button) =>
    attempt(async () => {
      await forget(button.dataset.id);
      learned = learned.filter(({ id }) => id !== button.dataset.id);
      render({ keepScroll: true });
      toast("Olvidado");
    }),
};
