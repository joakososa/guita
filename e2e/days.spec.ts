// Días on a phone (docs/specs/days.md). Given-When-Then, against the TEST-ONLY server. Each test uses a month that no
// other test touches, with invented expenses.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { fact, givenLists, load, open, sent, today, unique } from "./screen";

const months = [3, 4, 5, 6].map((back) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
});

async function given(request: APIRequestContext, date: string, detail: string, changes: object = {}) {
  const categories = await (await request.get("/api/categories")).json();
  const data = {
    phrase: detail,
    detail,
    amount: { cents: 1_000_000, currency: "ARS" },
    categoryId: categories.find((one: { name: string }) => one.name === "Amigos").id,
    date,
    loadedAt: new Date().toISOString(),
    ...changes,
  };
  expect((await request.post("/api/expenses", { data })).status()).toBe(201);
}
/** A month of the ones above, with nothing in it: what an earlier run left is discarded. */
async function emptyMonth(request: APIRequestContext, index: number) {
  const month = months[index]!;
  for (const { id, version } of await (await request.get(`/api/expenses?month=${month}`)).json()) {
    expect((await request.patch(`/api/expenses/${id}`, { data: { version, discarded: true } })).status()).toBe(200);
  }
  return month;
}
const goTo = async (page: Page, month: string) => {
  await page.getByRole("button", { name: "Días" }).click();
  await page.getByLabel("Mes", { exact: true }).selectOption(month);
};
const day = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);

test.beforeEach(({ request }) => givenLists(request));

test("DAY-01, DAY-02, DAY-04, DAY-05 a past month, day by day, with how many were with Mercado Pago", async ({ page, request }) => {
  // Given a past month with two days, one of them with cash and a card
  const month = await emptyMonth(request, 0);
  const [card] = await (await request.get("/api/cards")).json();
  await given(request, `${month}-05`, "Pollo");
  await given(request, `${month}-05`, "Kiosco", { payment: { method: "cash" }, amount: { cents: 200_000, currency: "ARS" } });
  await given(request, `${month}-05`, "Remera", { payment: { method: "card", cardId: card.id }, amount: { cents: 3_000_000, currency: "ARS" } });
  await given(request, `${month}-02`, "Taxi");
  // When he goes to that month
  await open(page);
  await goTo(page, month);
  // Then at the top is the month, and below the days, from newest to oldest
  await expect(page.locator(".hero")).toContainText("4");
  await expect(page.locator(".hero")).toContainText(`El día más caro fue el 5/${Number(month.slice(5))}, con $42.000.`);
  await expect(page.locator("#days > li")).toHaveCount(2);
  await expect(page.locator("#days > li").first()).toContainText("3 movimientos");
  await expect(day(page, `${month}-05`)).toContainText("1 con Mercado Pago · salió $12.000 · a tarjeta $30.000");
  await expect(day(page, `${month}-02`)).toContainText("1 movimiento");
  await expect(page.locator(".columns .spent")).toHaveCount(2);
});

test("DAY-03 one to complete counts in its day, with its mark", async ({ page, request }) => {
  // Given a day with one complete and one without amount
  const month = await emptyMonth(request, 1);
  await given(request, `${month}-10`, "Pollo");
  await given(request, `${month}-10`, "Algo", { amount: null });
  // When he goes to that month
  await open(page);
  await goTo(page, month);
  // Then both count, and only one adds
  await expect(day(page, `${month}-10`)).toContainText("2 movimientos");
  await expect(day(page, `${month}-10`)).toContainText("salió $10.000");
  await expect(day(page, `${month}-10`).locator(".item", { hasText: "Algo" })).toContainText("a completar");
});

test("MOV-01, MOV-02 from Días he changes an expense of any month, discards it, and goes back there", async ({ page, request }) => {
  // Given an expense of a past month
  const month = await emptyMonth(request, 2);
  await given(request, `${month}-20`, "Pollo");
  await open(page);
  await goTo(page, month);
  // When he changes its detail
  await day(page, `${month}-20`).locator(".item").click();
  await fact(page, "Detalle").click();
  await page.getByLabel("Detalle", { exact: true }).fill("Pollo al horno");
  await page.getByRole("button", { name: "Listo" }).click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  // Then he is back in that month, with the change
  await expect(page.getByLabel("Mes", { exact: true })).toHaveValue(month);
  await expect(day(page, `${month}-20`)).toContainText("Pollo al horno");
  // And if he discards it, the month is empty, and undoing brings it back
  await day(page, `${month}-20`).locator(".item").click();
  await page.getByRole("button", { name: "Descartar este gasto" }).click();
  await expect(page.locator("#days > li")).toHaveCount(0);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(day(page, `${month}-20`)).toContainText("Pollo al horno");
});

test("MOV-02 he restores a discarded expense from Descartados, just as it was", async ({ page, request }) => {
  // Given a discarded expense
  const what = unique("Lámpara");
  const month = months[0]!;
  await given(request, `${month}-11`, what);
  const [{ id, version }] = (await (await request.get(`/api/expenses?month=${month}`)).json()).filter((one: { detail: string }) => one.detail === what);
  await request.patch(`/api/expenses/${id}`, { data: { version, discarded: true } });
  await open(page);
  // When he looks for it in Más and restores it
  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("button", { name: "Descartados" }).click();
  const item = page.locator("#discarded .item", { hasText: what });
  await expect(item).toContainText("Amigos");
  await expect(item).toContainText("$10.000");
  await item.getByRole("button", { name: "Restaurar" }).click();
  // Then it leaves the list, and it is again in its day
  await expect(item).toHaveCount(0);
  await expect(page.locator("#toast")).toContainText("Restaurado");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.locator("#title")).toHaveText("Cargar");
  await goTo(page, month);
  await expect(day(page, `${month}-11`)).toContainText(what);
});

test("LOAD-07 without connection, the month has what was not sent yet", async ({ page, context }) => {
  // Given an expense loaded without connection
  const what = unique("Nube");
  await open(page);
  await context.setOffline(true);
  await load(page, `14 mil ${what}, amigos`);
  // When he goes to Días
  await page.getByRole("button", { name: "Días" }).click();
  // Then it is there, marked
  const item = page.locator("#days .item", { hasText: what });
  await expect(item).toContainText("sin enviar");
  // And a month that the phone does not have is not shown as if it were empty
  const current = await page.getByLabel("Mes", { exact: true }).inputValue();
  await page.getByLabel("Mes", { exact: true }).selectOption(months[0]!);
  await expect(page.locator("#unknown")).toContainText("no están en el teléfono");
  await expect(page.locator(".hero")).toHaveCount(0);
  await page.getByLabel("Mes", { exact: true }).selectOption(current);
  // And when the connection returns, the mark goes
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(item).not.toContainText("sin enviar");
  await page.getByRole("button", { name: "Cargar" }).click();
  await sent(today(page, what));
});

test("PWA-10 Días fits 320 px, with long details and big amounts", async ({ browser, request }) => {
  // Given a month with a long expense
  const month = await emptyMonth(request, 3);
  await given(request, `${month}-28`, "Un detalle larguísimo que no entra en una sola línea de ningún teléfono", { amount: { cents: 123_456_789_050, currency: "ARS" } });
  const page = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await open(page);
  await goTo(page, month);
  await expect(page.locator("#days > li")).toHaveCount(1);
  // When its width is measured
  // Then nothing goes past the screen
  expect(await page.evaluate(() => [document.documentElement, document.querySelector("#view")!].map((one) => one.scrollWidth - one.clientWidth))).toEqual([0, 0]);
});
