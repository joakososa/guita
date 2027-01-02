// Deudas: what others owe him and what he owes, per person (docs/specs/debts.md). What is left comes calculated from the
// server (ADR-0025). A payment here is an expense like any other, with that person.

import { readFigures } from "../rules/phrase.js";
import { figures, money, shortDay, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, closeSheet, notice, openSheet, render, toast } from "../shell.js";
import { addNow, cardOf, categoryOf, change, data, personOf, renamePerson, saveDebt } from "../store.js";
import { backToMore, orNothing, PAYMENTS } from "./pieces.js";
import { categoryOptions } from "./recurring.js";

export const key = "debts";
export const title = () => "Deudas";

const sum = (items) => items.reduce((total, { leftCents }) => total + leftCents, 0);
const pending = (side) => data.owed.filter((item) => item.side === side && item.leftCents > 0);
/** What he bought with somebody else's card is marked as paid in Vence (DEBT-07). */
const isHere = ({ from }) => from !== "card";
const listed = (texts) => texts.join(", ").replace(/, ([^,]*)$/, " y $1");

export const view = () => html`${backToMore}
  ${side("theirs", "Te deben", "Nadie te debe nada.")}
  ${side("his", "Debés", "No le debés nada a nadie.")}
  <button class="btn wide" data-act="add">Anotar una deuda</button>`;

function side(which, name, nothing) {
  const items = pending(which);
  const totals = ["ARS", "USD"].map((currency) => [sum(items.filter((item) => item.currency === currency)), currency]).filter(([cents]) => cents);
  const groups = Map.groupBy(items, groupOf);
  return html`<h2 class="sec">${name}${totals.length > 0 && html` <span class="num">${listed(totals.map(([cents, currency]) => money(cents, currency)))}</span>`}</h2>
    <ul class="list" id="${which}">${orNothing([...groups].map(([id, its]) => person(id, its)), nothing)}</ul>`;
}

/** Pesos and dollars go apart (DEBT-06). */
const groupOf = ({ side: which, personId, currency }) => [which, personId, currency].join("|");

function person(id, items) {
  const [{ personId, currency, side: which }] = items;
  const payable = items.some(isHere);
  return html`<li class="payment">
    <div class="between"><button class="plain" data-act="rename" data-id="${personId}"><b>${personOf(personId)?.name}</b></button><b class="num">${money(sum(items), currency)}</b></div>
    <ul class="inside">${items.map((item) => debt(item, which, items.length > 1))}</ul>
    ${payable && html`<button class="btn" data-act="pay" data-id="${id}">${which === "his" ? "Le pagué" : "Me devolvió"}</button>`}
  </li>`;
}

function debt({ from, id, detail, date, dueOn, currency, cents, leftCents }, which, isOneOfSeveral) {
  const about = [
    from === "expense" && `del ${shortDay(date)}`,
    from === "card" && "se paga en Vence",
    dueOn && from === "debt" && `vence el ${shortDay(dueOn)}`,
    leftCents < cents && `eran ${money(cents, currency)}, ya ${which === "his" ? "pagaste" : "te devolvió"} ${money(cents - leftCents, currency)}`,
  ].filter(Boolean);
  const text = html`<span>${from === "card" ? `Compras con la ${cardOf(id)?.name}` : (detail ?? "Sin detalle")}${about.length > 0 && html`<span class="meta">${about.join(" · ")}</span>`}</span>${isOneOfSeveral && html`<span class="num">${money(leftCents, currency)}</span>`}`;
  return html`<li>${from === "debt" ? html`<button class="item" data-act="edit" data-id="${id}">${text}</button>` : html`<div class="item">${text}</div>`}</li>`;
}

// ---------- paying ----------

const nameOfDebt = ({ categoryId }) => (categoryOf(categoryId) ?? data.categories.find(({ role }) => role === "debt"))?.name;

/**
 * The expense that pays those debts with one person: the oldest first, or `debtId` (DEBT-06). What he owed counts in the
 * category of what it was (DEBT-04).
 */
export function payingBack([{ personId, side: which, currency, categoryId }], { cents, date, method = "account", debtId = null, rate = data.dollar.rate }) {
  const isHis = which === "his";
  const signed = isHis ? cents : -cents;
  const { name } = personOf(personId);
  return {
    ...{ phrase: "", kind: "expense", detail: isHis ? `Le pagué a ${name}` : `Me devolvió ${name}`, date, installments: 1, payment: { method } },
    categoryId: categoryId ?? data.categories.find(({ role }) => role === "debt").id,
    ...{ amount: { cents: signed, currency }, rate: currency === "USD" ? rate : null },
    shares: [{ personId, cents: signed, settles: true, debtId }],
  };
}

/** What they gave him back or he paid, which can be a part (DEBT-02). Today's date is already there. */
export function payBack(items, debtId = null) {
  const [{ personId, side: which, currency }] = items;
  const { name } = personOf(personId);
  const isHis = which === "his";
  openSheet(
    html`<h2>${isHis ? `Le pagué a ${name}` : `${name} me devolvió`}</h2>
      <label>¿Cuánto?${currency === "USD" && " En dólares"}<input name="cents" inputmode="decimal" autocomplete="off" value="${figures(sum(items))}" /></label>
      <p class="meta">Puede ser una parte. ${isHis ? `Suma en ${listed([...new Set(items.map(nameOfDebt))])}.` : "No es un ingreso: baja lo que llevás en Deuda."}</p>
      <label>${isHis ? "¿Cómo lo pagaste?" : "¿Cómo te lo dio?"}<select name="method">${["account", "cash"].map((method) => html`<option value="${method}">${PAYMENTS[method]}</option>`)}</select></label>
      <label>¿Cuándo?<input name="day" type="date" value="${today()}" max="${today()}" /></label>
      ${buttons("Guardar")}`,
    (_, form) => {
      const cents = readFigures(form.get("cents"));
      const date = form.get("day");
      if (!cents) return "Poné cuánto fue.";
      if (!date || date > today()) return "El día tiene que ser hasta hoy.";
      attempt(async () => {
        const { id, version } = await addNow(payingBack(items, { cents, date, method: form.get("method"), debtId }));
        render({ keepScroll: true });
        toast(isHis ? `Le pagaste ${money(cents, currency)} a ${name}` : `${name} te devolvió ${money(cents, currency)}`, () =>
          attempt(async () => {
            await change(id, version, { discarded: true });
            render({ keepScroll: true });
          }),
        );
      });
      return null;
    },
  );
}

// ---------- recording what moves no money (DEBT-04, DEBT-08) ----------

const buttons = (text) => html`<p class="pill bad" data-error hidden></p>
  <div class="row"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary grow">${text}</button></div>`;

const options = (pairs, chosen) => pairs.map(([value, name]) => html`<option value="${value}" ${value === chosen && "selected"}>${name}</option>`);

function edit(one = null) {
  const date = one?.date ?? today();
  const debtCategory = data.categories.find(({ role }) => role === "debt")?.id;
  openSheet(
    html`<h2>${one ? "Cambiar deuda" : "Anotar una deuda"}</h2>
      <label>¿Con quién?<input name="person" maxlength="40" autocomplete="off" list="people" placeholder="Nombre" value="${personOf(one?.personId)?.name}" /></label>
      <datalist id="people">${data.people.map(({ name }) => html`<option value="${name}"></option>`)}</datalist>
      <label>¿Quién debe?<select name="side">${options([["theirs", "Me debe a mí"], ["his", "Le debo yo"]], one?.side)}</select></label>
      <div class="two"><label>¿Cuánto?<input name="cents" inputmode="decimal" autocomplete="off" placeholder="0" value="${one && figures(one.amount.cents)}" /></label>
        <label>Moneda<select name="currency">${options([["ARS", "Pesos"], ["USD", "Dólares"]], one?.amount.currency)}</select></label></div>
      <label>¿De qué es?<input name="detail" maxlength="200" autocomplete="off" placeholder="Opcional" value="${one?.detail}" /></label>
      <p class="meta" data-side="theirs" ${one?.side === "his" && "hidden"}>Es para lo que te deben de antes: no cuenta en este mes. Si se lo prestás ahora, cargalo como un gasto: “le presté 30 mil a Caro”.</p>
      <div data-side="his" ${one?.side !== "his" && "hidden"}>
        <label>Categoría<select name="categoryId">${categoryOptions(one?.categoryId ?? debtCategory)}</select></label>
        <p class="meta">Cuenta ahí el día que se lo pagues, no ahora.</p>
        <label>¿Hasta cuándo tenés para pagar?<input name="dueOn" type="date" min="${date}" value="${one?.dueOn}" /></label>
        <p class="meta">Si ponés una fecha, aparece en Vence.</p>
      </div>
      ${buttons("Guardar")}
      ${one && html`<button type="button" class="btn link discard" data-act="discard" data-id="${one.id}">Descartar esta deuda</button>`}`,
    (_, form) => {
      const person = form.get("person").trim();
      const cents = readFigures(form.get("cents"));
      const isHis = form.get("side") === "his";
      const dueOn = (isHis && form.get("dueOn")) || null;
      if (!/[\p{L}\p{N}]/u.test(person)) return "Poné con quién es.";
      if (!cents) return "Poné cuánto es.";
      if (dueOn && dueOn < date) return `La fecha de pago no puede ser antes del ${shortDay(date)}.`;
      const body = { person, side: form.get("side"), amount: { cents, currency: form.get("currency") }, detail: form.get("detail").trim() || null, date, dueOn, categoryId: isHis ? form.get("categoryId") : null };
      if (one) save(one, body);
      else save(null, body, isHis ? `Le debés ${money(cents, body.amount.currency)} a ${person}` : `${person} te debe ${money(cents, body.amount.currency)}`, (saved) => save(saved, { discarded: true }));
      return null;
    },
  );
}

/** What he owes has a category and a date; what others owe him does not (DEBT-05). */
export function onChange(target) {
  if (target.name !== "side") return;
  for (const part of document.querySelectorAll("#sheet [data-side]")) part.hidden = part.dataset.side !== target.value;
}

const save = (one, body, text, undo) =>
  attempt(async () => {
    const { ok, current } = await saveDebt(one, body);
    render({ keepScroll: true });
    if (!ok) notice("Esa deuda cambió en otro lado. Así está ahora.");
    else if (text) toast(text, () => undo(current));
  });

function rename({ dataset }) {
  const one = personOf(dataset.id);
  openSheet(
    html`<h2>Cambiar el nombre</h2><input aria-label="Nombre" maxlength="40" autocomplete="off" value="${one.name}" />${buttons("Guardar")}`,
    (text) => {
      const name = text.trim();
      if (!/[\p{L}\p{N}]/u.test(name)) return "Ponele un nombre.";
      attempt(async () => {
        const { ok, current } = await renamePerson(one, name);
        render({ keepScroll: true });
        if (!ok) notice(current.id === one.id ? `“${current.name}” cambió en otro lado. Así está ahora.` : `Ya tenés a “${current.name}”.`);
      });
      return null;
    },
  );
}

const find = ({ dataset }) => data.debts.find(({ id }) => id === dataset.id);

export const actions = {
  add: () => edit(),
  edit: (button) => edit(find(button)),
  rename,
  pay: ({ dataset }) => payBack(data.owed.filter((item) => isHere(item) && item.leftCents > 0 && groupOf(item) === dataset.id)),
  discard(button) {
    const one = find(button);
    closeSheet();
    save(one, { discarded: true }, "Descartada", (current) => save(current, { discarded: false }));
  },
};
