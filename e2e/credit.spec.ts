// His cards, their dates and his rules on a phone (docs/specs/credit.md). Given-When-Then, against the TEST-ONLY server.
// Every name and amount is invented.

import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { asSomebodyNew as test, open } from "./screen";

const pesos = (amount: number) => amount * 100;
const now = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
/** That many months from the current one, YYYY-MM. */
const month = (count: number) => {
  const [year = 0, number = 0] = now().split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
};
async function add(request: APIRequestContext, path: string, data: object): Promise<{ id: string }> {
  const res = await request.post(`/api/${path}`, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return res.json() as Promise<{ id: string }>;
}
async function goToCards(page: Page) {
  await page.getByRole("button", { name: "Más", exact: true }).click();
  await page.getByRole("button", { name: "Tarjetas y reglas" }).click();
}
/** With one, the app does not start by asking for his categories (CAT-01). */
test.beforeEach(async ({ request }) => void (await add(request, "categories", { name: "Ropa", color: "#2f6fde" })));
const card = (page: Page, name: string) => page.locator("#cards .item", { hasText: name });
const done = (page: Page) => page.getByRole("button", { name: "Listo" }).click();

test("CRED-02, CRED-11, CRED-12 he says when a card closes, when it is due and whose it is", async ({ page, request }) => {
  // Given a card without dates
  await add(request, "cards", { name: "Azul" });
  await open(page);
  await goToCards(page);
  await expect(card(page, "Azul")).toContainText("Falta cuándo cierra y cuándo vence");
  // When he sets them, first with a day that does not exist
  await card(page, "Azul").click();
  await page.getByLabel("Día de cierre").fill("41");
  await page.getByLabel("Día de vencimiento").fill("5");
  await done(page);
  await expect(page.locator("[data-error]")).toHaveText("Los días van del 1 al 31.");
  await page.getByLabel("Día de cierre").fill("25");
  await page.getByLabel("Día en que pagás los dólares").fill("28");
  await page.getByLabel("¿De quién es?").fill("Ana");
  await done(page);
  // Then the card says it
  await expect(card(page, "Azul")).toContainText("Cierra el 25 y vence el 5. Los dólares, el 28.");
  await expect(card(page, "Azul")).toContainText("Es de Ana");
  // And when the bank moves the next closing, the previous statements stay as they were
  await card(page, "Azul").click();
  await page.getByLabel("Día de cierre").fill("26");
  await page.getByLabel("Desde el resumen que cierra en").selectOption({ index: 1 });
  await done(page);
  await expect(card(page, "Azul")).toContainText("Cierra el 26");
  const [saved] = await (await request.get("/api/cards")).json();
  expect(saved.dates.map(({ closingDay }: { closingDay: number }) => closingDay)).toEqual([25, 26]);
});

test("CRED-04 the dollars cannot be due after the pesos, and without a day they are due together", async ({ page, request }) => {
  await add(request, "cards", { name: "Azul" });
  await open(page);
  await goToCards(page);
  await card(page, "Azul").click();
  await page.getByLabel("Día de cierre").fill("25");
  await page.getByLabel("Día de vencimiento").fill("5");
  await page.getByLabel("Día en que pagás los dólares").fill("8");
  await done(page);
  await expect(page.locator("[data-error]")).toHaveText("Los dólares se pagan antes que los pesos, o el mismo día.");
  await page.getByLabel("Día en que pagás los dólares").fill("");
  await done(page);
  await expect(card(page, "Azul")).toContainText("Cierra el 25 y vence el 5.");
  await expect(card(page, "Azul")).not.toContainText("dólares");
});

test("CRED-07, CRED-18 he sets his rules, and sees which months go over his limit", async ({ page, request }) => {
  // Given headphones in 3 instalments of $30.000 and a fridge in 2 of $50.000
  const { id: cardId } = await add(request, "cards", { name: "Azul", dates: { from: month(-1), closingDay: 31, dueDay: 10 } });
  for (const [detail, amount, installments] of [["Auriculares", 90_000, 3], ["Heladera", 100_000, 2]] as const) {
    await add(request, "expenses", { phrase: "", detail, date: now(), loadedAt: new Date().toISOString(), amount: { cents: pesos(amount), currency: "ARS" }, payment: { method: "card", cardId }, installments });
  }
  await open(page);
  await goToCards(page);
  const months = page.locator("#installments li");
  await expect(months.filter({ hasText: "$80.000" })).toHaveCount(2);
  await expect(months.filter({ hasText: "de más" })).toHaveCount(0);
  // When he puts a limit of $70.000
  await page.getByLabel("Tope por mes").fill("70.000");
  await page.getByLabel("Tope por mes").blur();
  // Then the two months of $80.000 are over it, and the one of $30.000 is not
  await expect(months.filter({ hasText: "$10.000 de más" })).toHaveCount(2);
  await expect(months.filter({ hasText: "$30.000" })).not.toContainText("de más");
  // And his rules are still there when he comes back
  await page.getByLabel("Compras grandes, desde").fill("80.000");
  await page.getByLabel("Compras grandes, desde").blur();
  await page.getByLabel("Compras en dólares").uncheck();
  await expect.poll(async () => (await request.get("/api/card-rules")).json()).toMatchObject({ limitCents: pesos(70_000), largeCents: pesos(80_000), dollars: false, subscriptions: true });
  await page.reload();
  await goToCards(page);
  await expect(page.getByLabel("Compras grandes, desde")).toHaveValue("80.000");
  await expect(page.getByLabel("Compras en dólares")).not.toBeChecked();
  // And an empty one is no rule
  await page.getByLabel("Tope por mes").fill("");
  await page.getByLabel("Tope por mes").blur();
  await expect(months.filter({ hasText: "de más" })).toHaveCount(0);
});
