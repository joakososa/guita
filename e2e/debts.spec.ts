// What others owe him and what he owes, on a phone (docs/specs/debts.md). Given-When-Then, against the TEST-ONLY server.
// Every name and amount is invented.

import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { asSomebodyNew as test, open } from "./screen";

const pesos = (amount: number) => amount * 100;
const now = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
/** That many days from today. */
const inDays = (count: number) => new Date(Date.parse(now()) + count * 86_400_000).toISOString().slice(0, 10);
const shortDay = (day: string) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;

async function add(request: APIRequestContext, path: string, data: object): Promise<{ id: string }> {
  const res = await request.post(`/api/${path}`, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return res.json() as Promise<{ id: string }>;
}
const owed = (cents: number, currency = "ARS") => ({ amount: { cents, currency }, date: inDays(-20) });
async function goToDebts(page: Page) {
  await page.getByRole("button", { name: "Más", exact: true }).click();
  await page.getByRole("button", { name: "Deudas" }).click();
}
const goToMonth = (page: Page) => page.getByRole("button", { name: "Mes", exact: true }).click();
const goToDue = (page: Page) => page.getByRole("button", { name: "Vence", exact: true }).click();
const theirs = (page: Page, name: string) => page.locator("#theirs > li", { hasText: name });
const his = (page: Page, name: string) => page.locator("#his > li", { hasText: name });
const payment = (page: Page, name: string) => page.locator("#payments > li", { hasText: name });
const ofMonth = (page: Page, name: string) => page.locator("#plan > li", { hasText: name });
const saveSheet = (page: Page) => page.locator("#sheet").getByRole("button", { name: "Guardar", exact: true }).click();

let ropa: string;
/** A month that started 20 days ago, with something in it. */
async function givenMonth(request: APIRequestContext) {
  const { id } = await add(request, "budgets", { startedOn: inDays(-20), salaryCents: pesos(1_000_000) });
  await request.patch(`/api/budgets/${id}`, { data: { version: 1, confirmed: true } });
}
test.beforeEach(async ({ request }) => {
  ropa = (await add(request, "categories", { name: "Ropa", color: "#2f6fde" })).id;
});

test("DEBT-01, DEBT-02, DEBT-08 he records what they owed him from before, and a part comes back", async ({ page, request }) => {
  // Given a month that has started, and nobody who owes him
  await givenMonth(request);
  await open(page);
  await goToDebts(page);
  await expect(page.locator("#theirs")).toContainText("Nadie te debe nada");
  // When he records that Juan owes him $40.000 since before
  await page.getByRole("button", { name: "Anotar una deuda" }).click();
  await saveSheet(page);
  await expect(page.locator("[data-error]")).toHaveText("Poné con quién es.");
  await expect(page.getByLabel("¿Hasta cuándo tenés para pagar?")).toBeHidden();
  await page.getByLabel("¿Con quién?").fill("Juan");
  await page.getByLabel("¿Cuánto?").fill("40.000");
  await page.getByLabel("¿De qué es?").fill("Entrada");
  await saveSheet(page);
  await expect(theirs(page, "Juan")).toContainText("$40.000");
  // Then the month does not change
  await page.getByRole("button", { name: "Cerrar" }).click();
  await goToMonth(page);
  await expect(ofMonth(page, "Deuda")).toHaveCount(0);
  // When Juan gives back $15.000
  await goToDebts(page);
  await theirs(page, "Juan").getByRole("button", { name: "Me devolvió" }).click();
  await expect(page.getByLabel("¿Cuánto?")).toHaveValue("40.000");
  await page.getByLabel("¿Cuánto?").fill("15.000");
  await saveSheet(page);
  // Then he owes $25.000, and Deuda goes down
  await expect(theirs(page, "Juan")).toContainText("eran $40.000, ya te devolvió $15.000");
  await expect(page.locator("h2", { hasText: "Te deben" })).toContainText("$25.000");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.locator("h2", { hasText: "Te deben" })).toContainText("$40.000");
  await theirs(page, "Juan").getByRole("button", { name: "Me devolvió" }).click();
  await saveSheet(page);
  await expect(page.locator("#theirs")).toContainText("Nadie te debe nada");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await goToMonth(page);
  await expect(ofMonth(page, "Deuda")).toContainText("−$40.000");
});

test("DEBT-04, DEBT-05 what he owes with a date is in Vence, and counts in its category when he pays it", async ({ page, request }) => {
  // Given that he records that he owes Pablo $50.000 of Ropa, for today
  await givenMonth(request);
  await open(page);
  await goToDebts(page);
  await page.getByRole("button", { name: "Anotar una deuda" }).click();
  await page.getByLabel("¿Con quién?").fill("Pablo");
  await page.getByLabel("¿Quién debe?").selectOption({ label: "Le debo yo" });
  await page.getByLabel("¿Cuánto?").fill("50.000");
  await page.getByLabel("¿De qué es?").fill("Campera");
  await page.getByLabel("Categoría").selectOption({ label: "Ropa" });
  await page.getByLabel("¿Hasta cuándo tenés para pagar?").fill(now());
  await saveSheet(page);
  await expect(his(page, "Pablo")).toContainText(`vence el ${shortDay(now())}`);
  // Then it is one more payment, and it is committed in Ropa
  await page.getByRole("button", { name: "Cerrar" }).click();
  await goToDue(page);
  await expect(payment(page, "Pagarle a Pablo")).toContainText("Campera");
  await expect(payment(page, "Pagarle a Pablo")).toContainText("Vence hoy");
  await goToMonth(page);
  await expect(ofMonth(page, "Ropa")).toContainText("$50.000 a pagar");
  await ofMonth(page, "Ropa").getByRole("button").click();
  await expect(page.locator("#to-pay")).toContainText("Pagarle a Pablo");
  // When he pays a part, and then the rest
  await goToDue(page);
  await payment(page, "Pagarle a Pablo").getByRole("button", { name: "Ya pagué" }).click();
  await expect(page.locator("#sheet")).toContainText("Suma en Ropa");
  await page.getByLabel("¿Cuánto?").fill("20.000");
  await saveSheet(page);
  await expect(payment(page, "Pagarle a Pablo")).toContainText("$30.000");
  await payment(page, "Pagarle a Pablo").getByRole("button", { name: "Ya pagué" }).click();
  await saveSheet(page);
  await expect(payment(page, "Pagarle a Pablo")).toHaveCount(0);
  // Then it is spent, and he owes nothing
  await goToMonth(page);
  await expect(ofMonth(page, "Ropa")).toContainText("$50.000");
  await expect(ofMonth(page, "Ropa")).not.toContainText("a pagar");
  await goToDebts(page);
  await expect(page.locator("#his")).toContainText("No le debés nada a nadie");
});

test("DEBT-01, DEBT-06 he corrects a debt and a name, and pesos and dollars go apart", async ({ page, request }) => {
  // Given that Caro owes him pesos and dollars
  await add(request, "debts", { side: "theirs", person: "Caro", detail: "Taxi", ...owed(pesos(15_000)) });
  await add(request, "debts", { side: "theirs", person: "Caro", detail: "Libro", ...owed(2_000, "USD") });
  await add(request, "debts", { side: "theirs", person: "Juan", detail: "Cena", ...owed(pesos(5_000)) });
  await open(page);
  await goToDebts(page);
  await expect(page.locator("h2", { hasText: "Te deben" })).toContainText("$20.000 y US$ 20");
  await expect(theirs(page, "Caro")).toHaveCount(2);
  // When he corrects the amount of one
  await theirs(page, "Taxi").getByRole("button", { name: /Taxi/ }).click();
  await page.getByLabel("¿Cuánto?").fill("18.000");
  await saveSheet(page);
  await expect(theirs(page, "Taxi")).toContainText("$18.000");
  // And corrects the name, first with the one of somebody else
  await theirs(page, "Taxi").getByRole("button", { name: "Caro", exact: true }).click();
  await page.getByLabel("Nombre").fill("juan");
  await saveSheet(page);
  await expect(page.locator("#notice")).toHaveText("Ya tenés a “Juan”.");
  await theirs(page, "Taxi").getByRole("button", { name: "Caro", exact: true }).click();
  await page.getByLabel("Nombre").fill("Carolina");
  await saveSheet(page);
  // Then it is corrected everywhere
  await expect(theirs(page, "Carolina")).toHaveCount(2);
  // And the one that was a mistake goes, and comes back if he undoes it
  await theirs(page, "Libro").getByRole("button", { name: /Libro/ }).click();
  await page.getByRole("button", { name: "Descartar esta deuda" }).click();
  await expect(theirs(page, "Libro")).toHaveCount(0);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(theirs(page, "Libro")).toContainText("US$ 20");
});

test("DEBT-07 what he bought with Ana's card is there, and is paid in Vence", async ({ page, request }) => {
  // Given a purchase in 3 instalments with Ana's card
  const { id: cardId } = await add(request, "cards", { name: "Verde", owner: "Ana", dates: { from: inDays(-60).slice(0, 7), closingDay: 31, dueDay: 10 } });
  const purchase = { phrase: "", detail: "Mochila", categoryId: ropa, date: now(), loadedAt: new Date().toISOString() };
  await add(request, "expenses", { ...purchase, amount: { cents: pesos(60_000), currency: "ARS" }, payment: { method: "card", cardId }, installments: 3 });
  await open(page);
  await goToDebts(page);
  // Then he owes it to her, and it is not paid from here
  await expect(his(page, "Ana")).toContainText("$60.000");
  await expect(his(page, "Ana")).toContainText("Compras con la Verde");
  await expect(his(page, "Ana").getByRole("button", { name: "Le pagué" })).toHaveCount(0);
});

test("BUD-24, DEBT-05 at Cobré he says that he had already paid what he owed", async ({ page, request }) => {
  // Given two debts that were due 5 days ago, one of them in dollars
  await givenMonth(request);
  const late = { side: "his", categoryId: ropa, dueOn: inDays(-5) };
  await add(request, "debts", { ...late, person: "Pablo", ...owed(pesos(50_000)) });
  await add(request, "debts", { ...late, person: "Caro", ...owed(1_000, "USD") });
  await open(page);
  await goToMonth(page);
  // When he is paid, and marks both with what the dollars cost
  await page.getByRole("button", { name: "Cobré" }).click();
  await page.getByRole("button", { name: /Mi sueldo/ }).click();
  await page.getByLabel(/Pagarle a Pablo/).check();
  await page.getByLabel(/Pagarle a Caro/).check();
  await page.getByLabel("Pesos que te costaron los US$ 10").fill("15.500");
  await page.getByRole("button", { name: "Armar el mes" }).click();
  await page.getByRole("button", { name: /^Empezar / }).click();
  await expect(page.locator("#title")).toHaveText("Mes");
  // Then they count in the month that ended, and nothing is left to pay
  await page.locator("#month").selectOption({ index: 1 });
  await expect(ofMonth(page, "Ropa")).toContainText("$65.500");
  await goToDue(page);
  await expect(payment(page, "Pagarle a")).toHaveCount(0);
  await goToDebts(page);
  await expect(page.locator("#his")).toContainText("No le debés nada a nadie");
});
