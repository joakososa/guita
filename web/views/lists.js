// Categorías and Tarjetas: two lists of names that work the same (CAT-01 to CAT-06, CARD-01). The first time, Categorías
// proposes a list for him to adjust.

import { FIRST_CATEGORIES, freeColor, PALETTE } from "../rules/first-categories.js";
import { normalize } from "../rules/learned.js";
import { html } from "../lib/html.js";
import { attempt, closeSheet, leaveMore, notice, openSheet, render, toast } from "../shell.js";
import { data, saveItem } from "../store.js";
import { backToMore, dot } from "./pieces.js";

/** What he is adjusting before starting: the ids go from the first moment, so that sending them again repeats nothing. */
let proposed = FIRST_CATEGORIES.map((one) => ({ ...one, id: crypto.randomUUID() }));
/** From the first one that is sent until all of them arrived, the proposal stays on the screen. */
let isStarting = false;

/** He has not chosen his categories yet: only the two that always exist. */
export const isFirstTime = () => isStarting || (data.categories.length > 0 && data.categories.every(({ role }) => role));

function screenOf({ list, title, word, about, hasColor }) {
  const first = () => hasColor && isFirstTime();
  /** What is on the screen: his list or, the first time, the proposal. */
  const items = () => (first() ? proposed : data[list]);
  const find = (id) => items().find((item) => item.id === id);

  function view() {
    if (first()) return firstView();
    const active = data[list].filter(({ archivedAt }) => !archivedAt);
    const archived = data[list].filter(({ archivedAt }) => archivedAt);
    return html`${backToMore}
      <p class="meta">${about}</p>
      <ul class="list" id="${list}">${active.map(row)}</ul>
      <button class="btn wide" data-act="add">Agregar ${word}</button>
      ${archived.length > 0 && html`<h2 class="sec">Archivadas</h2>
        <p class="meta">No aparecen al cargar. Sus gastos las conservan.</p>
        <ul class="list" id="archived">${archived.map(
          (item) => html`<li class="item"><span>${nameOf(item)}</span><button class="btn link" data-act="bringBack" data-id="${item.id}">Volver a usar</button></li>`,
        )}</ul>`}`;
  }

  const firstView = () => html`<p class="intro">Estas son para empezar. Sacá las que no uses, cambiales el nombre y agregá las tuyas. Después las podés cambiar cuando quieras.</p>
    <ul class="list" id="${list}">${proposed.map(
      (item) => html`<li class="item"><button class="plain" data-act="edit" data-id="${item.id}">${nameOf(item)}</button>
        <button class="btn link" data-act="remove" data-id="${item.id}" aria-label="Sacar ${item.name}">Sacar</button></li>`,
    )}</ul>
    <button class="btn wide" data-act="add">Agregar otra</button>
    <button class="btn primary wide" data-act="begin" ${proposed.length === 0 && "disabled"}>Empezar con ${proposed.length === 1 ? "esta" : `estas ${proposed.length}`}</button>`;

  const nameOf = (item) => html`<span class="cat">${hasColor && dot(item)}<span>${item.name}</span></span>`;
  const row = (item) => html`<li><button class="item" data-act="edit" data-id="${item.id}">
    <span>${nameOf(item)}${item.role && html`<span class="meta">Está siempre</span>`}</span><span class="meta" aria-hidden="true">›</span></button></li>`;

  function editor(item) {
    const color = item?.color ?? freeColor(items().map((one) => one.color));
    openSheet(
      html`<h2>${item ? `Cambiar ${word}` : `Agregar ${word}`}</h2>
        <input aria-label="Nombre" name="name" maxlength="40" autocomplete="off" placeholder="Nombre" value="${item?.name}" />
        ${hasColor && html`<fieldset class="colors"><legend class="meta">Color</legend>${[...new Set([color, ...PALETTE])]
          .sort((a, b) => PALETTE.indexOf(a) - PALETTE.indexOf(b))
          .map((one, i) => html`<input type="radio" name="color" value="${one}" style="--c:${one}" aria-label="Color ${i + 1}" ${one === color && "checked"} />`)}</fieldset>`}
        <p class="pill bad" data-error hidden></p>
        <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Listo</button></div>
        ${item && !first() && !item.role && html`<button type="button" class="btn link discard" data-act="archive" data-id="${item.id}">Archivar</button>`}`,
      (text, form) => {
        const name = text.trim();
        if (!normalize(name)) return "Ponele un nombre.";
        const taken = items().find((other) => other.id !== item?.id && normalize(other.name) === normalize(name));
        if (taken) return takenBy(taken);
        const changes = { name, ...(hasColor && { color: form.get("color") }) };
        if (first()) {
          proposed = item ? proposed.map((one) => (one === item ? { ...one, ...changes } : one)) : [...proposed, { ...changes, id: crypto.randomUUID() }];
          queueMicrotask(render);
        } else {
          save(item, changes);
        }
        return null;
      },
    );
  }

  const takenBy = ({ name, archivedAt }) => `Ya tenés “${name}”${archivedAt ? ", archivada: la podés volver a usar" : ""}.`;

  const save = (item, changes, done) =>
    attempt(async () => {
      const { ok, current } = await saveItem(list, item, changes);
      render({ keepScroll: true });
      if (ok) return done?.(current);
      notice(current.id === item?.id ? `“${current.name}” cambió en otro lado. Así está ahora.` : takenBy(current));
    });

  const actions = {
    add: () => editor(null),
    edit: (button) => editor(find(button.dataset.id)),
    archive(button) {
      closeSheet();
      save(find(button.dataset.id), { archived: true }, (archived) => toast("Archivada", () => save(archived, { archived: false })));
    },
    bringBack: (button) => save(find(button.dataset.id), { archived: false }),
    remove(button) {
      proposed = proposed.filter(({ id }) => id !== button.dataset.id);
      render({ keepScroll: true });
    },
    begin: (button) =>
      attempt(async () => {
        button.disabled = true; // a second touch does not send them twice
        isStarting = true;
        // If the connection fails in the middle, he touches again: the ones that arrived are not repeated.
        try {
          for (const one of proposed) await saveItem(list, null, one);
        } finally {
          button.disabled = false;
        }
        isStarting = false;
        leaveMore();
        toast("Listo. Ya podés cargar.");
      }),
  };

  return { key: list, title: () => title, view, actions };
}

export const categories = screenOf({
  list: "categories",
  title: "Categorías",
  word: "categoría",
  about: "Una sola lista para todo lo que gastás, pagues con lo que pagues.",
  hasColor: true,
});
export const cards = screenOf({
  list: "cards",
  title: "Tarjetas",
  word: "tarjeta",
  about: "Con estos nombres la app reconoce con cuál pagaste. El cierre y el vencimiento llegan más adelante.",
  hasColor: false,
});
