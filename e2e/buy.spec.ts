// ¿Lo compro? on a phone (docs/specs/buy.md). Given-When-Then, against the TEST-ONLY server, where a dollar costs $1.500.
// Every name and amount is invented.

import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { asSomebodyNew as test, open } from "./screen";

const pesos = (amount: number) => amount * 100;
const now = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
async function add(request: APIRequestContext, path: string, data: object): Promise<{ id: string }> {
  const res = await request.post(`/api/${path}`, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return res.json() as Promise<{ id: string }>;
}
const goToBuy = (page: Page) => page.getByRole("button", { name: "¿Lo compro?", exact: true }).click();
const answer = (page: Page) => page.locator("#answer");

let salidas: string;
/** A month that starts today, with $100.000 for Salidas. */
async function givenMonth(request: APIRequestContext) {
  const { id } = await add(request, "budgets", { startedOn: now(), salaryCents: pesos(1_000_000) });
  await add(request, `budgets/${id}/estimates`, { id: crypto.randomUUID(), categoryId: salidas, cents: pesos(100_000), ongoing: false, reason: null });
  const res = await request.patch(`/api/budgets/${id}`, { data: { version: 1, confirmed: true } });
  expect(res.ok(), await res.text()).toBe(true);
}
test.beforeEach(async ({ request }) => {
  salidas = (await add(request, "categories", { name: "Salidas", color: "#d6409f" })).id;
});
async function ask(page: Page, price: string, pay = "Mercado Pago") {
  await page.getByLabel("Precio total").fill(price);
  await page.getByLabel("Categoría").selectOption({ label: "Salidas" });
  await page.getByLabel("¿Cómo lo pagarías?").selectOption({ label: pay });
}

test("BUY-01, BUY-02, BUY-03 he asks before buying, and the answer changes as he writes", async ({ page, request }) => {
  // Given a month with $100.000 for Salidas
  await givenMonth(request);
  await open(page);
  await goToBuy(page);
  await expect(answer(page)).toContainText("Poné el precio y la categoría");
  // When he asks for something that does not fit
  await ask(page, "130.000");
  // Then it says no, with the numbers
  await expect(answer(page)).toContainText("No te conviene");
  await expect(answer(page)).toContainText("te quedan $100.000 en Salidas y cuesta $130.000");
  await expect(page.locator("#in-category")).toContainText("te faltan $30.000");
  // And with half of it, the first day, it is enough but fast; with little, it is fine
  await page.getByLabel("Precio total").fill("50.000");
  await expect(answer(page)).toContainText("Pensalo");
  await expect(answer(page)).toContainText("vas más rápido que el mes en Salidas");
  await page.getByLabel("Precio total").fill("2.000");
  await expect(answer(page)).toContainText("Dale");
  await expect(page.locator("#in-category")).toContainText("quedarían $98.000");
  // And in dollars it says how much it is
  await page.getByLabel("Precio total").fill("100");
  await page.getByLabel("Moneda").selectOption({ label: "Dólares" });
  await expect(answer(page)).toContainText("No te conviene");
  await expect(answer(page)).toContainText("US$ 100 son $150.000");
  // And nothing was saved
  expect(await (await request.get(`/api/expenses?month=${now().slice(0, 7)}`)).json()).toEqual([]);
});

test("BUY-02, BUY-03, CRED-18 with a card it looks at the month of each instalment", async ({ page, request }) => {
  // Given a card, and a limit of $20.000 a month in instalments
  await givenMonth(request);
  await add(request, "cards", { name: "Azul", dates: { from: now().slice(0, 7), closingDay: 31, dueDay: 10 } });
  const { version } = await (await request.get("/api/card-rules")).json();
  await request.patch("/api/card-rules", { data: { version, limitCents: pesos(20_000) } });
  await open(page);
  await goToBuy(page);
  await expect(page.getByLabel("Cuotas")).toBeHidden();
  // When he asks for 3 instalments of $10.000
  await ask(page, "30.000", "Azul");
  await page.getByLabel("Cuotas").fill("3");
  // Then it is fine, and it says which budget it used
  await expect(answer(page)).toContainText("Dale");
  await expect(answer(page)).toContainText("todavía no están armados: usé el presupuesto de");
  await expect(page.locator("#in-category > li")).toHaveCount(3);
  await expect(page.locator("#in-category > li").first()).toContainText("quedarían $90.000");
  await expect(page.locator("#ahead")).toContainText("Sin esto, $0");
  // And with instalments of $30.000 it goes over his limit
  await page.getByLabel("Precio total").fill("90.000");
  await expect(answer(page)).toContainText("No te conviene");
  await expect(answer(page)).toContainText("Tu tope es $20.000");
  // And coming back, what he wrote is still there
  await page.getByRole("button", { name: "Vence", exact: true }).click();
  await goToBuy(page);
  await expect(page.getByLabel("Precio total")).toHaveValue("90.000");
});

test("BUY-05 without a month it only looks at his card rules, and says so", async ({ page, request }) => {
  // Given a card without its dates and no month
  await add(request, "cards", { name: "Azul" });
  await open(page);
  await goToBuy(page);
  // When he asks
  await ask(page, "900.000");
  // Then
  await expect(answer(page)).toContainText("solo miré tus reglas de tarjeta");
  await page.getByLabel("¿Cómo lo pagarías?").selectOption({ label: "Azul" });
  await expect(answer(page)).toContainText("Falta cuándo cierra y cuándo vence Azul");
});
