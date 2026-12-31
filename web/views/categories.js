// Categorías: with their sub-categories, colours and key words (CAT-01 to CAT-10). The first time it proposes a list for
// him to adjust; until he starts, that list is only on the phone.

import { readList, tree } from "../rules/categories.js";
import { FIRST_CATEGORIES, freeColor, PALETTE } from "../rules/first-categories.js";
import { normalize } from "../rules/learned.js";
import { html } from "../lib/html.js";
import { attempt, leaveMore, openSheet, render, toast } from "../shell.js";
import { data, saveAll } from "../store.js";
import { actionsOf, archiveButton, archivedOnes, openEditor, save, takenBy } from "./lists.js";
import { backToMore, dot } from "./pieces.js";

export const key = "categories";
export const title = () => "Categorías";

const newOne = (name, color, parentId = null) => ({ id: crypto.randomUUID(), name, color, parentId, keywords: [] });

/** What he is adjusting before starting: the ids go from the first moment, so that sending them again repeats nothing. */
let proposed = FIRST_CATEGORIES.map(({ name, color }) => newOne(name, color));
/** From the first one that is sent until all of them arrived, the proposal stays on the screen. */
let isStarting = false;

/** He has not chosen his categories yet: only the two that always exist. */
export const isFirstTime = () => isStarting || (data.categories.length > 0 && data.categories.every(({ role }) => role));

const isFixed = ({ role }) => role;
/** All the names there are, also while he adjusts the proposal. */
const known = () => (isFirstTime() ? [...proposed, ...data.categories.filter(isFixed)] : data.categories);
const find = (id) => known().find((one) => one.id === id);
const colorOf = (one) => find(one.parentId)?.color ?? one.color;
const used = () => known().filter(({ parentId }) => !parentId).map(({ color }) => color);
const isUsable = ({ archivedAt }) => !archivedAt;

// ---------- the list ----------

const nameOf = (one) => html`<span class="cat">${dot({ color: colorOf(one) })}<span>${one.name}</span></span>`;
const keywordsOf = ({ keywords }) => keywords?.length > 0 && html`<span class="meta">${keywords.join(", ")}</span>`;

const family = (row) => ({ category, inside }) => html`<li>${row(category, nameOf(category))}
  ${inside.length > 0 && html`<ul class="inside">${inside.map((one) => html`<li>${row(one, html`<span>${one.name}</span>`)}</li>`)}</ul>`}</li>`;

const toChange = (one, name) => html`<button class="item" data-act="edit" data-id="${one.id}">
  <span>${name}${one.role && html`<span class="meta">Está siempre</span>`}${keywordsOf(one)}</span><span class="meta" aria-hidden="true">›</span></button>`;
const toAdjust = (one, name) => html`<div class="item"><button class="plain" data-act="edit" data-id="${one.id}">${name}${keywordsOf(one)}</button>
  <button class="btn link" data-act="remove" data-id="${one.id}" aria-label="Sacar ${one.name}">Sacar</button></div>`;

export function view() {
  if (isFirstTime()) {
    return html`<p class="intro">Estas son para empezar. Sacá las que no uses, cambiales el nombre y agregá las tuyas. O pegá tu lista. Después las podés cambiar cuando quieras.</p>
      <button class="btn wide" data-act="paste">Pegar mi lista</button>
      <ul class="list" id="categories">${tree(proposed).map(family(toAdjust))}</ul>
      <button class="btn wide" data-act="add">Agregar otra</button>
      <button class="btn primary wide" data-act="begin" ${proposed.length === 0 && "disabled"}>Empezar con ${proposed.length === 1 ? "esta" : `estas ${proposed.length}`}</button>`;
  }
  // The ones archived with their category come back with it.
  const archived = tree(data.categories.filter(({ archivedAt }) => archivedAt));
  const withIt = new Map(archived.map(({ category, inside }) => [category.id, inside]));
  return html`${backToMore}
    <p class="meta">Una sola lista para todo lo que gastás, pagues con lo que pagues.</p>
    <ul class="list" id="categories">${tree(data.categories.filter(isUsable)).map(family(toChange))}</ul>
    <button class="btn wide" data-act="add">Agregar categoría</button>
    <button class="btn wide" data-act="paste">Pegar una lista</button>
    ${archivedOnes(archived.map(({ category }) => category), nameOf, ({ id }) => withIt.get(id).length > 0 && html`<span class="meta">Con ${withIt.get(id).map(({ name }) => name).join(", ")}</span>`)}`;
}

// ---------- adding and changing ----------

function edit(item, inside = item?.parentId ?? null) {
  const color = item && !item.parentId ? item.color : freeColor(used());
  const canGoInside = !item?.role && !known().some(({ parentId }) => item && parentId === item.id);
  const parents = known().filter((one) => one.id !== item?.id && !one.parentId && !one.role && isUsable(one));
  openEditor({
    item,
    word: inside ? "sub-categoría" : "categoría",
    fields: html`${canGoInside && html`<label>Dentro de
        <select name="parentId"><option value="">Ninguna</option>${parents.map(({ id, name }) => html`<option value="${id}" ${id === inside && "selected"}>${name}</option>`)}</select></label>`}
      <fieldset class="colors" ${inside && "hidden"}><legend class="meta">Color</legend>${[...new Set([color, ...PALETTE])]
        .sort((a, b) => PALETTE.indexOf(a) - PALETTE.indexOf(b))
        .map((one, i) => html`<input type="radio" name="color" value="${one}" style="--c:${one}" aria-label="Color ${i + 1}" ${one === color && "checked"} />`)}</fieldset>
      <label>Palabras clave<input name="keywords" autocomplete="off" placeholder="Separadas con comas" value="${item?.keywords.join(", ")}" /></label>
      <p class="meta">Si decís una de estas al cargar, el gasto va acá. Quedan solo en tu base de datos.</p>`,
    below: html`${item && !item.parentId && !item.role && html`<button type="button" class="btn link discard" data-act="addInside" data-id="${item.id}">Agregar una sub-categoría</button>`}
      ${item && !item.role && !isFirstTime() && archiveButton(item)}`,
    submit(name, form) {
      const others = known().filter(({ id }) => id !== item?.id);
      const taken = others.find((other) => normalize(other.name) === normalize(name));
      if (taken) return takenBy(taken);
      const keywords = form.get("keywords").split(",").map((word) => word.trim()).filter((word) => normalize(word));
      if (keywords.length > 30 || keywords.some((word) => word.length > 40)) return "Hasta 30 palabras clave, de 40 letras cada una.";
      for (const word of keywords) {
        const owner = others.find((other) => other.keywords?.some((one) => normalize(one) === normalize(word)));
        if (owner) return `“${word}” ya es una palabra clave de ${owner.name}.`;
      }
      const parentId = canGoInside ? form.get("parentId") || null : (item?.parentId ?? null);
      const changes = { name, keywords, ...(canGoInside && { parentId }), ...(!parentId && { color: form.get("color") }) };
      if (!isFirstTime()) {
        save("categories", item, changes);
        return null;
      }
      proposed = item ? proposed.map((one) => (one === item ? { ...one, ...changes } : one)) : [...proposed, { ...newOne(name, color), ...changes }];
      queueMicrotask(() => render({ keepScroll: true }));
      return null;
    },
  });
}

/** A sub-category has the colour of its category. */
export function onChange(target) {
  if (target.name === "parentId") document.querySelector("#sheet .colors").hidden = target.value !== "";
}

// ---------- his list as text (CAT-10) ----------

const paste = () =>
  openSheet(
    html`<h2>Pegar una lista</h2>
      <p class="meta">Una categoría por línea. Las sub-categorías, después de dos puntos y separadas con comas.</p>
      <textarea class="list-text" rows="8" aria-label="Lista" placeholder="Salidas: Citas, Amigos, Familia&#10;Delivery"></textarea>
      <p class="pill bad" data-error hidden></p>
      <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">Listo</button></div>`,
    (text) => {
      const { problem, categories } = readList(text);
      if (problem) return problem;
      const { wrong, steps } = stepsFor(categories, isFirstTime() ? data.categories.filter(isFixed) : data.categories);
      if (wrong) return wrong;
      if (isFirstTime()) {
        proposed = steps.map(({ body }) => body);
        queueMicrotask(render);
        return null;
      }
      attempt(async () => {
        await saveAll(steps);
        render({ keepScroll: true });
        toast(steps.length ? "Lista agregada" : "Ya tenías todas");
      });
      return null;
    },
  );

/** What to add, and what to move because in the list it is inside another one. What he has and is not there stays. */
function stepsFor(categories, current) {
  const byName = new Map(current.map((one) => [normalize(one.name), one]));
  const colors = current.filter(({ parentId }) => !parentId).map(({ color }) => color);
  const steps = [];
  for (const { name, inside } of categories) {
    let parent = byName.get(normalize(name));
    if (parent && inside.length && (parent.role || parent.parentId || parent.archivedAt)) return { wrong: `“${parent.name}” no puede tener sub-categorías.` };
    if (!parent) {
      parent = newOne(name, freeColor(colors));
      colors.push(parent.color);
      steps.push({ item: null, body: parent });
    }
    for (const one of inside) {
      const his = byName.get(normalize(one));
      if (!his) steps.push({ item: null, body: newOne(one, parent.color, parent.id) });
      else if (his.role || current.some(({ parentId }) => parentId === his.id)) return { wrong: `“${his.name}” no puede ir dentro de otra.` };
      else if (his.parentId !== parent.id) steps.push({ item: his, body: { parentId: parent.id } });
    }
  }
  return { steps };
}

export const actions = {
  add: () => edit(null),
  addInside: (button) => edit(null, button.dataset.id),
  edit: (button) => edit(find(button.dataset.id)),
  paste,
  remove(button) {
    const { id } = button.dataset;
    proposed = proposed.filter((one) => one.id !== id && one.parentId !== id);
    render({ keepScroll: true });
  },
  begin: (button) =>
    attempt(async () => {
      button.disabled = true; // a second touch does not send them twice
      isStarting = true;
      // If the connection fails in the middle, he touches again: the ones that arrived are not repeated.
      try {
        await saveAll(proposed.map((body) => ({ item: null, body })));
      } finally {
        button.disabled = false;
      }
      isStarting = false;
      leaveMore();
      toast("Listo. Ya podés cargar.");
    }),
  ...actionsOf("categories"),
};
