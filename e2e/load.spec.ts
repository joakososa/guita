// Cargar on a phone (docs/specs/loading.md, expenses.md, learning.md, dollars.md). Given-When-Then, against the
// TEST-ONLY server (e2e/worker.ts), where a dollar costs $1.500.

import { expect, test } from "@playwright/test";
import { fact, givenLists, load, open, save, say, sent, toComplete, today, unique, updated } from "./screen";

test.beforeEach(async ({ request, page }) => {
  await givenLists(request);
  await open(page);
});

test("LOAD-01, LOAD-03 a phrase shows each datum apart, and is saved with everything", async ({ page, request }) => {
  // Given a phrase with every datum
  const what = unique("Zapatillas");
  // When he types it
  await say(page, `60 mil ${what} en 3 cuotas con tarjeta inventada, amigos`);
  // Then he sees each one before saving
  await expect(page.getByRole("button", { name: "Cambiar el monto" })).toHaveText("$60.000");
  await expect(fact(page, "Detalle")).toContainText(what);
  await expect(fact(page, "Categoría")).toContainText("Amigos");
  await expect(fact(page, "Fecha")).toContainText("Hoy");
  await expect(fact(page, "Forma de pago")).toContainText("Inventada");
  await expect(fact(page, "Cuotas")).toContainText("3 de $20.000");
  // And once saved it is among today's (LOAD-09), with the field empty for the next one
  await save(page);
  await expect(today(page, what)).toContainText("$60.000");
  await expect(page.getByRole("textbox", { name: "Gasto" })).toHaveValue("");
  await sent(today(page, what));
  const month = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).slice(0, 7);
  const saved = await (await request.get(`/api/expenses?month=${month}`)).json();
  expect(saved.find((one: { detail: string }) => one.detail === what)).toMatchObject({ phrase: `60 mil ${what} en 3 cuotas con tarjeta inventada, amigos`, installments: 3 });
});

test("LOAD-02 he corrects a datum, and editing the phrase keeps it except the amount", async ({ page }) => {
  // Given a phrase whose category and amount he corrected
  const what = unique("pollo");
  await say(page, `14 mil ${what}`);
  await fact(page, "Categoría").click();
  await page.getByRole("dialog").getByRole("button", { name: "Amigos" }).click();
  await page.getByRole("button", { name: "Cambiar el monto" }).click();
  await page.getByLabel("Monto", { exact: true }).fill("13.500");
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByRole("button", { name: "Cambiar el monto" })).toHaveText("$13.500");
  // When he edits the phrase
  await say(page, `15 mil ${what}`);
  // Then the amount is read again and the category stays
  await expect(page.getByRole("button", { name: "Cambiar el monto" })).toHaveText("$15.000");
  await expect(fact(page, "Categoría")).toContainText("Amigos");
});

test("LOAD-04, LOAD-05 what is missing something is saved to complete, and leaves the list when completed", async ({ page }) => {
  // Given a phrase without amount or category
  const what = unique("").trim(); // a word the app cannot know
  await load(page, what);
  await expect(toComplete(page, what)).toContainText("falta el monto y la categoría");
  await sent(toComplete(page, what));
  // When he opens it, it shows its phrase and what is missing
  await toComplete(page, what).click();
  await expect(page.locator(".said")).toHaveText(`“${what}”`);
  await page.getByRole("button", { name: "Cambiar el monto" }).click();
  await page.getByLabel("Monto", { exact: true }).fill("eso");
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText("Fijate, eso no lo entiendo.")).toBeVisible();
  await page.getByLabel("Monto", { exact: true }).fill("8000");
  await page.getByRole("button", { name: "Listo" }).click();
  await fact(page, "Categoría").click();
  await page.getByRole("dialog").getByRole("button", { name: "Súper" }).click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  // Then it is one more of today's
  await expect(today(page, what)).toContainText("$8.000");
  await expect(toComplete(page, what)).toHaveCount(0);
});

test("LOAD-06 he undoes it, and the corrected phrase is saved once", async ({ page, request }) => {
  // Given an expense just saved
  const what = unique("Helado");
  await load(page, `14 mil ${what}, amigos`);
  await sent(today(page, what));
  // When he undoes it
  await page.getByRole("button", { name: "Deshacer" }).click();
  // Then the phrase comes back, and the corrected one is the only one that stays
  await expect(page.getByRole("textbox", { name: "Gasto" })).toHaveValue(`14 mil ${what}, amigos`);
  await load(page, `15 mil ${what}, amigos`);
  await expect(today(page, what)).toHaveCount(1);
  await expect(today(page, what)).toContainText("$15.000");
  const discarded = await (await request.get("/api/expenses?state=discarded")).json();
  expect(discarded.filter((one: { detail: string }) => one.detail === what)).toEqual([]);
});

test("LOAD-06 undoing one that did not leave the phone sends nothing", async ({ page, context, request }) => {
  // Given an expense loaded without connection
  const what = unique("Sin señal");
  await context.setOffline(true);
  await load(page, `14 mil ${what}, amigos`);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(today(page, what)).toHaveCount(0);
  // When the connection returns
  await context.setOffline(false);
  await page.reload();
  await updated(page);
  // Then the server never knows it as an expense that counts
  const all = await (await request.get("/api/expenses.csv")).text();
  expect(all).not.toContain(what);
});

test("LOAD-07 an answer that is lost does not duplicate it, and what he changed meanwhile also arrives", async ({ page, request }) => {
  // Given that the server saves the expense but its answer gets lost
  const what = unique("Perdido");
  let lose = true;
  await page.route("**/api/expenses", async (route) => {
    if (!lose || route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await load(page, `14 mil ${what}, amigos`);
  await expect(today(page, what)).toContainText("sin enviar");
  // When he corrects it before the connection returns
  await today(page, what).click();
  await page.getByRole("button", { name: "Cambiar el monto" }).click();
  await page.getByLabel("Monto", { exact: true }).fill("16000");
  await page.getByRole("button", { name: "Listo" }).click();
  await save(page);
  lose = false;
  await page.reload();
  await updated(page);
  // Then there is one, with the correction
  await expect(today(page, what)).toHaveCount(1);
  await expect(today(page, what)).toContainText("$16.000");
  await sent(today(page, what));
  const sheet = await (await request.get("/api/expenses.csv")).text();
  expect(sheet.split(`${what};`).length - 1).toBe(1);
});

test("LRN-01 the second time, the category is learned", async ({ page }) => {
  // Given a detail he put in Súper
  const what = unique("Cosas");
  await say(page, `14 mil ${what}`);
  await fact(page, "Categoría").click();
  await page.getByRole("dialog").getByRole("button", { name: "Súper" }).click();
  await save(page);
  await sent(today(page, what));
  // When he loads it again
  await say(page, `9 mil ${what}`);
  // Then it is already there, and it says why
  await expect(fact(page, "Categoría")).toContainText("Súper aprendida");
});

test("USD-01, USD-02, USD-04 in dollars it shows the rate, its bank and the pesos, and he can change it", async ({ page }) => {
  // Given an expense in dollars
  const what = unique("Curso");
  await say(page, `20 dólares ${what}, amigos`);
  // Then it shows where the pesos come from
  await expect(page.getByRole("button", { name: "Cambiar el monto" })).toHaveText("US$ 20");
  await expect(page.getByText("Son $30.000 en pesos.")).toBeVisible();
  await expect(fact(page, "Cotización")).toContainText("$1.500");
  await expect(fact(page, "Cotización")).toContainText("Bancor");
  // When he sets the rate by hand
  await fact(page, "Cotización").click();
  await page.getByLabel("Pesos por dólar").fill("1600");
  await page.getByRole("button", { name: "Listo" }).click();
  // Then it counts with that one
  await expect(page.getByText("Son $32.000 en pesos.")).toBeVisible();
  await save(page);
  await expect(today(page, what)).toContainText("US$ 20");
  await expect(today(page, what)).toContainText("$32.000");
});

test("LOAD-02 one tap changes the currency, and 20 becomes 20 dollars", async ({ page }) => {
  // Given a phrase that does not say the currency
  await say(page, `20 ${unique("curso")}`);
  await expect(page.getByRole("button", { name: "Cambiar el monto" })).toHaveText("$20.000");
  // When he taps US$
  await page.getByRole("button", { name: "Dólares" }).click();
  // Then it is 20 dollars
  await expect(page.getByRole("button", { name: "Cambiar el monto" })).toHaveText("US$ 20");
});

test("MOV-02 he discards an expense and can undo it", async ({ page }) => {
  // Given an expense
  const what = unique("Repetido");
  await load(page, `14 mil ${what}, amigos`);
  await sent(today(page, what));
  // When he discards it
  await today(page, what).click();
  await page.getByRole("button", { name: "Descartar este gasto" }).click();
  await expect(today(page, what)).toHaveCount(0);
  // Then undoing brings it back
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(today(page, what)).toBeVisible();
});

test("what he types is never run as part of the page", async ({ page }) => {
  // Given a detail with HTML
  const what = unique("<img src=x onerror=document.title='roto'>");
  await say(page, "14 mil algo, amigos");
  await fact(page, "Detalle").click();
  await page.getByLabel("Detalle", { exact: true }).fill(what);
  await page.getByRole("button", { name: "Listo" }).click();
  // When it is shown while loading, in the list and in its field
  await expect(fact(page, "Detalle")).toContainText(what);
  await save(page);
  // Then it is only text
  await expect(today(page, what)).toBeVisible();
  await expect(page).toHaveTitle("Guita");
  await expect(page.locator("#view img")).toHaveCount(0);
});
