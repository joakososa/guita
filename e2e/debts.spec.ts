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

const day = (page: Page, text: string) => page.locator("#today .item", { hasText: text });
const fact = (page: Page, name: string) => page.locator(".fact", { hasText: name });
const say = (page: Page, phrase: string) => page.getByRole("textbox", { name: "Gasto" }).fill(phrase);
const save = (page: Page) => page.getByRole("button", { name: "Guardar", exact: true }).click();
const sent = (item: ReturnType<typeof day>) => expect(item).not.toContainText("sin enviar");

test("PHR-14, EXP-05 he loads a dinner that is split, and each one appears in Te deben", async ({ page, request }) => {
  // Given a month that has started, and a dinner between 3
  await givenMonth(request);
  await add(request, "categories", { name: "Salidas", color: "#d6409f" });
  await open(page);
  await say(page, "60 mil cena entre 3 con Juan y Caro, salidas");
  // Then he sees the part of each one and his, before saving
  await expect(fact(page, "Te deben una parte")).toContainText("Juan $20.000 y Caro $20.000");
  await expect(page.locator("#understood")).toContainText("Lo tuyo son $20.000");
  await expect(page.locator("#effect")).toContainText("Con esto vas $20.000");
  // When he corrects the parts, first with more than the whole
  await fact(page, "Te deben una parte").click();
  await page.getByLabel("Cuánto te debe").first().fill("50.000");
  await expect(page.locator("#own")).toHaveText("Las partes suman más que el gasto");
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.locator("[data-error]")).toHaveText("Las partes suman más que el gasto.");
  await page.getByRole("button", { name: "Agregar persona" }).click();
  await page.getByLabel("Persona", { exact: true }).last().fill("Ana");
  await page.getByRole("button", { name: "Partes iguales" }).click();
  await expect(page.locator("#own")).toHaveText("Lo tuyo: $15.000");
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(fact(page, "Te deben una parte")).toContainText("Juan $15.000, Caro $15.000 y Ana $15.000");
  await save(page);
  await sent(day(page, "Cena"));
  await expect(day(page, "Cena")).toContainText("lo tuyo, $15.000");
  // Then only his part is in Salidas, and the rest in Deuda
  await goToMonth(page);
  await expect(ofMonth(page, "Salidas")).toContainText("$15.000");
  await expect(ofMonth(page, "Deuda")).toContainText("$45.000");
  await ofMonth(page, "Deuda").getByRole("button").click();
  await expect(page.locator("#expenses")).toContainText("Cena");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await goToDebts(page);
  await expect(page.locator("#theirs > li")).toHaveCount(3);
  await expect(theirs(page, "Ana")).toContainText("Cena");
});

test("DEBT-01, DEBT-02 he lends with a phrase, and part of it comes back with another", async ({ page, request }) => {
  // Given a month that has started
  await givenMonth(request);
  await open(page);
  // When he lends, correcting the amount and the name
  await say(page, "le presté 30 mil a Caro");
  await expect(fact(page, "Le prestaste a")).toContainText("Caro");
  await expect(fact(page, "Categoría")).toHaveCount(0);
  await page.getByRole("button", { name: "Cambiar el monto" }).click();
  await page.getByLabel("Monto", { exact: true }).fill("35.000");
  await page.getByRole("button", { name: "Listo" }).click();
  await fact(page, "Le prestaste a").click();
  await page.getByLabel("¿Con quién?").fill("Carolina");
  await page.getByRole("button", { name: "Listo" }).click();
  await save(page);
  await sent(day(page, "Préstamo a Carolina"));
  await goToDebts(page);
  await expect(theirs(page, "Carolina")).toContainText("$35.000");
  // And she gives back a part
  await page.getByRole("button", { name: "Cerrar" }).click();
  await say(page, "Carolina me devolvió 10 mil");
  await expect(page.locator("#understood")).toContainText("No es un ingreso");
  await save(page);
  await sent(day(page, "Me devolvió"));
  // Then she owes the rest, which is what is left in Deuda
  await goToDebts(page);
  await expect(theirs(page, "Carolina")).toContainText("$25.000");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await goToMonth(page);
  await expect(ofMonth(page, "Deuda")).toContainText("$25.000");
  // And somebody who is not in Debts only lowers Deuda (the loans from before)
  await page.getByRole("button", { name: "Cargar", exact: true }).click();
  await say(page, "Juan me devolvió 5 mil");
  await expect(page.locator("#understood")).toContainText("No tenés anotado en Deudas que Juan te deba algo");
});

test("EXP-05, MOV-01 he splits an expense that was already saved", async ({ page, request }) => {
  // Given an expense of today that was all his
  await add(request, "expenses", { phrase: "taxi", detail: "Taxi", categoryId: ropa, date: now(), loadedAt: new Date().toISOString(), amount: { cents: pesos(8_000), currency: "ARS" }, payment: { method: "account" } });
  await open(page);
  await day(page, "Taxi").click();
  // When Juan has to pay half of it
  await fact(page, "Te deben una parte").click();
  await page.getByLabel("Persona", { exact: true }).fill("Juan");
  await page.getByRole("button", { name: "Partes iguales" }).click();
  await page.getByRole("button", { name: "Listo" }).click();
  await save(page);
  // Then he owes it to him, and it can be taken out again
  await expect(day(page, "Taxi")).toContainText("lo tuyo, $4.000");
  await day(page, "Taxi").click();
  await fact(page, "Te deben una parte").click();
  await page.getByLabel("Persona", { exact: true }).fill("");
  await page.getByLabel("Cuánto te debe").fill("");
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(fact(page, "Te deben una parte")).toContainText("Nadie");
  await save(page);
  await expect(day(page, "Taxi")).not.toContainText("lo tuyo");
});

test("DEBT-04, DEBT-05 he says what he owes with a phrase, and it goes to Deudas and to Vence", async ({ page, request }) => {
  // Given a month that has started
  await givenMonth(request);
  await open(page);
  // When he says what he owes, with its category, and adds the date
  await say(page, "le debo 50 mil a Pablo de una campera, ropa");
  await expect(fact(page, "Le debés a")).toContainText("Pablo");
  await expect(fact(page, "Forma de pago")).toHaveCount(0);
  await fact(page, "¿Hasta cuándo?").click();
  await page.getByRole("dialog").getByLabel("¿Hasta cuándo tenés para pagar?").fill(inDays(1));
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.locator("#understood")).toContainText("Queda en Deudas y en Vence. Cuenta en Ropa el día que se lo pagues.");
  await save(page);
  // Then it is not an expense of today
  await expect(page.locator("#today")).toContainText("Todavía no cargaste nada");
  await expect(page.locator("#to-complete")).toHaveCount(0);
  await goToDebts(page);
  await expect(his(page, "Pablo")).toContainText("Una campera");
  await expect(his(page, "Pablo")).toContainText(`vence el ${shortDay(inDays(1))}`);
  expect(await (await request.get(`/api/expenses?month=${now().slice(0, 7)}`)).json()).toEqual([]);
  // And paying him with a phrase counts in Ropa
  await page.getByRole("button", { name: "Cerrar" }).click();
  await say(page, "le pagué 50 mil a Pablo");
  await expect(page.locator("#understood")).toContainText("Suma en Ropa y baja lo que le debés.");
  await save(page);
  await sent(day(page, "Le pagué a Pablo"));
  await goToMonth(page);
  await expect(ofMonth(page, "Ropa")).toContainText("$50.000");
  await expect(ofMonth(page, "Deuda")).toHaveCount(0);
});

test("DEBT-04, LOAD-06 undoing it takes it out of Deudas, and the phrase comes back", async ({ page, request }) => {
  // Given what he has just loaded
  await open(page);
  await say(page, "le debo 50 mil a Pablo");
  await save(page);
  await expect.poll(async () => (await (await request.get("/api/debts")).json()).debts).toHaveLength(1);
  // When he undoes it
  await page.getByRole("button", { name: "Deshacer" }).click();
  // Then it is not there
  await expect(page.getByRole("textbox", { name: "Gasto" })).toHaveValue("le debo 50 mil a Pablo");
  expect((await (await request.get("/api/debts")).json()).debts).toEqual([]);
});

test("DEBT-04, LOAD-07 without connection it waits on the phone, without counting, and then it is sent", async ({ page, request, context }) => {
  // Given a month that has started, and no connection
  await givenMonth(request);
  await open(page);
  await context.setOffline(true);
  // When he says what he owes, and then corrects to whom
  await say(page, "le debo 50 mil a Pablo");
  await save(page);
  await expect(page.locator("#to-complete")).toContainText("va a Deudas");
  await expect(page.locator("#to-complete")).toContainText("sin enviar");
  await goToMonth(page);
  await expect(ofMonth(page, "Deuda")).toHaveCount(0);
  await page.getByRole("button", { name: "Cargar", exact: true }).click();
  await page.locator("#to-complete .item").click();
  await fact(page, "Le debés a").click();
  await page.getByRole("dialog").getByLabel("¿A quién le debés?").fill("Ana");
  await page.getByRole("button", { name: "Listo" }).click();
  await save(page);
  // Then it arrives once, when the connection comes back
  await context.setOffline(false);
  await expect(page.locator("#to-complete")).toHaveCount(0);
  await goToDebts(page);
  await expect(his(page, "Ana")).toContainText("$50.000");
  await expect(page.locator("#his > li")).toHaveCount(1);
});

test("DEBT-04, LOAD-05 what was left to complete without its amount goes to Deudas when he completes it", async ({ page, request }) => {
  // Given "le debo a Pablo", without how much
  await open(page);
  await say(page, "le debo a Pablo");
  await page.getByRole("button", { name: "Guardar a completar" }).click();
  await expect(page.locator("#to-complete")).toContainText("falta el monto");
  await expect(page.locator("#to-complete")).not.toContainText("sin enviar");
  // When he completes it
  await page.locator("#to-complete .item").click();
  await page.getByRole("button", { name: "Cambiar el monto" }).click();
  await page.getByLabel("Monto", { exact: true }).fill("50.000");
  await page.getByRole("button", { name: "Listo" }).click();
  await save(page);
  // Then it is only in Deudas
  await expect(page.locator("#to-complete")).toHaveCount(0);
  const { debts } = await (await request.get("/api/debts")).json();
  expect(debts).toMatchObject([{ side: "his", amount: { cents: pesos(50_000) }, detail: null }]);
});
