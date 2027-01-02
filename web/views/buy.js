// ¿Lo compro?: whether it is a good idea, and why (docs/specs/buy.md). The answer comes from rules/buy.js; nothing is saved.

import { answerTo } from "../rules/buy.js";
import { comingMonths } from "../rules/credit.js";
import { pesosOf } from "../rules/expense.js";
import { nameMonth } from "../rules/month.js";
import { readFigures } from "../rules/phrase.js";
import { capital, money, monthName, today } from "../lib/format.js";
import { html, put } from "../lib/html.js";
import { cardOf, categoryOf, data, openBudget, openMonth, spanOf, startedMonths } from "../store.js";
import { againstRule, BANKS } from "./load.js";
import { bar, PAYMENTS } from "./pieces.js";
import { categoryOptions } from "./recurring.js";

export const key = "buy";
export const title = () => "¿Lo compro?";

const MONTHS_AHEAD = 3;
const MOST_INSTALLMENTS = 24;

/** What he is thinking of buying, as he wrote it. `pay` is a method or the id of a card. */
const asked = { what: "", price: "", currency: "ARS", categoryId: "", pay: "account", installments: "1" };
const isCard = () => !PAYMENTS[asked.pay];

const listed = (texts) => texts.join(", ").replace(/, ([^,]*)$/, " y $1");
const option = (value, name, chosen) => html`<option value="${value}" ${value === chosen && "selected"}>${name}</option>`;

export const view = () => html`<div id="answer">${answer()}</div>
  <div class="ask">
    <h2>La compra</h2>
    <p class="meta">Cambiá lo que quieras. No se guarda nada.</p>
    <label>¿Qué querés comprar?<input name="what" maxlength="200" autocomplete="off" placeholder="Opcional" value="${asked.what}" /></label>
    <div class="two"><label>Precio total<input name="price" inputmode="decimal" autocomplete="off" placeholder="0" value="${asked.price}" /></label>
      <label>Moneda<select name="currency">${option("ARS", "Pesos", asked.currency)}${option("USD", "Dólares", asked.currency)}</select></label></div>
    <label>Categoría<select name="categoryId"><option value="">Elegí una</option>${categoryOptions(asked.categoryId)}</select></label>
    <div class="two"><label>¿Cómo lo pagarías?<select name="pay">${["account", "cash"].map((method) => option(method, PAYMENTS[method], asked.pay))}${data.cards
      .filter(({ archivedAt }) => !archivedAt)
      .map(({ id, name }) => option(id, name, asked.pay))}</select></label>
      <label id="installments-field" ${!isCard() && "hidden"}>Cuotas<input name="installments" inputmode="numeric" maxlength="2" autocomplete="off" value="${asked.installments}" /></label></div>
  </div>
  <div id="impact">${impact()}</div>`;

/** What he wrote as a purchase made today, or what is still needed to answer. */
function read() {
  const cents = readFigures(asked.price);
  if (!cents || !asked.categoryId) return { needs: "Poné el precio y la categoría, y te digo si te conviene." };
  const installments = isCard() ? Number(asked.installments) : 1;
  if (!Number.isInteger(installments) || installments < 1 || installments > MOST_INSTALLMENTS) return { needs: `Poné en cuántas cuotas, hasta ${MOST_INSTALLMENTS}.` };
  const amount = { cents, currency: asked.currency };
  const pesosCents = pesosOf({ amount, rate: data.dollar.rate });
  if (pesosCents === null) return { needs: "Todavía no tengo la cotización del dólar. Probá con el precio en pesos." };
  if (isCard() && !cardOf(asked.pay).dates.length) return { needs: `Falta cuándo cierra y cuándo vence ${cardOf(asked.pay).name}. Ponelo en Más, Tarjetas y reglas.` };
  const payment = isCard() ? { method: "card", cardId: asked.pay } : { method: asked.pay };
  return { purchase: { id: "", detail: null, categoryId: asked.categoryId, date: today(), amount, pesosCents, payment, installments } };
}

const situation = () => {
  const budget = openBudget();
  return { today: today(), cards: data.cards, categories: data.categories, payments: data.payments, rules: data.rules, months: startedMonths(), to: budget ? spanOf(budget).to : "", budget };
};

// ---------- the answer (BUY-01, BUY-02, BUY-05) ----------

const ANSWERS = { no: "No te conviene", think: "Pensalo", yes: "Dale" };

function answer() {
  const { needs, purchase } = read();
  if (needs) return html`<div class="hero verdict"><p class="meta">${needs}</p></div>`;
  const result = answerTo(purchase, situation());
  const { amount, pesosCents } = purchase;
  const supposed = result.months.filter(({ isSupposed }) => isSupposed).map(({ name }) => monthName(name));
  return html`<div class="hero verdict" role="status">
    <div class="big ${result.answer}">${ANSWERS[result.answer]}</div>
    ${result.reasons.length ? result.reasons.map((one) => html`<p>${reason(one, purchase)}</p>`) : html`<p>${openMonth() ? `Entra en lo que tenés para ${categoryOf(result.months[0].categoryId).name} y no va contra ninguna regla.` : "No va contra tus reglas de tarjeta."}</p>`}
    ${!openMonth() && html`<p class="meta">Todavía no armaste ningún mes, así que solo miré tus reglas de tarjeta.</p>`}
    ${supposed.length > 0 && html`<p class="meta">${capital(listed(supposed))} todavía no ${supposed.length > 1 ? "están armados" : "está armado"}: usé el presupuesto de ${monthName(nameMonth(openMonth().startedOn))}.</p>`}
    ${amount.currency === "USD" && html`<p class="meta">${money(amount.cents, "USD")} son ${money(pesosCents)}, al dólar de ${BANKS[data.dollar.rate.source]}.</p>`}
  </div>`;
}

function reason(one, { installments }) {
  const name = one.categoryId && categoryOf(one.categoryId).name;
  if (one.why === "fast") return `Te alcanza, pero con esto vas más rápido que el mes en ${name}.`;
  if (one.why === "savings") return `Te alcanza, pero te pasaste en otras categorías: ${money(one.cents)} saldrían de lo que apartaste para ahorrar.`;
  if (one.why !== "short") return againstRule({ ...one, rule: one.why });
  const [first, ...rest] = one.months;
  const what = installments > 1 ? "la cuota es de" : "cuesta";
  const has = first.budgetCents === null ? `no estimaste nada en ${name}` : first.freeCents ? `te quedan ${money(first.freeCents)} en ${name}` : `no te queda nada en ${name}`;
  return `En ${monthName(first.name)} ${has} y ${what} ${money(first.cents)}.${rest.length ? ` Tampoco te alcanza en ${listed(rest.map((month) => monthName(month.name)))}.` : ""}`;
}

// ---------- with it and without it (BUY-03) ----------

const KEY = html`<ul class="parts-key meta"><li><i></i>lo que ya tenés</li><li><i class="due"></i>esta compra</li></ul>`;

function impact() {
  const { purchase } = read();
  const budget = openBudget();
  if (!purchase || !budget) return "";
  const { months } = answerTo(purchase, situation());
  const category = categoryOf(months[0].categoryId);
  return html`<h2 class="sec">Qué le hace a ${category.name}</h2>${KEY}
    <ul class="list" id="in-category">${months.map((month) => inCategory(month, category))}</ul>
    ${isCard() && ahead(months, purchase)}`;
}

function inCategory({ name, budgetCents, takenCents, cents }, { color }) {
  const before = (budgetCents ?? 0) - takenCents;
  const after = before - cents;
  return html`<li class="planned"><span class="between"><b>${capital(monthName(name))}</b>${after < 0 ? html`<b class="pill bad num">te faltan ${money(-after)}</b>` : html`<span class="num">quedarían <b>${money(after)}</b></span>`}</span>
    ${bar({ color, spent: takenCents, committed: cents, plan: budgetCents })}
    <span class="meta num">${before < 0 ? `Sin esto ya te pasaste ${money(-before)}` : `Sin esto quedan ${money(before)}`}, de ${money(budgetCents ?? 0)}</span></li>`;
}

/** Everything he has to pay in the next months: cards, instalments and what repeats. */
function ahead(months, { installments }) {
  const coming = comingMonths(data.payments, { startedOn: openMonth().startedOn, months: startedMonths(), today: today(), count: Math.max(MONTHS_AHEAD, installments + 1) });
  const rows = coming.map(({ name, pesosCents }) => ({ name, before: pesosCents, cents: months.find((one) => one.name === name)?.cents ?? 0 }));
  const max = Math.max(1, ...rows.map(({ before, cents }) => before + cents));
  return html`<h2 class="sec">Lo que pagás cada mes</h2>
    <p class="meta">Tarjetas, cuotas, gastos recurrentes y deudas con fecha.</p>
    <ul class="list" id="ahead">${rows.map(({ name, before, cents }) => html`<li class="planned"><span class="between"><b>${capital(monthName(name))}</b><b class="num">${money(before + cents)}</b></span>
      ${bar({ color: "var(--text)", spent: before, committed: cents, max })}
      ${cents > 0 && html`<span class="meta num">Sin esto, ${money(before)}</span>`}</li>`)}</ul>`;
}

// ---------- what he touches ----------

export function onInput(target) {
  if (!(target.name in asked)) return;
  asked[target.name] = target.value;
  document.querySelector("#installments-field").hidden = !isCard();
  put(document.querySelector("#answer"), answer());
  put(document.querySelector("#impact"), impact());
}

export const actions = {};
