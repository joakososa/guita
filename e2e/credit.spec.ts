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

/** A card whose purchases of today are paid next month or the following one, and headphones in 3 instalments of $30.000. */
async function givenHeadphones(request: APIRequestContext, categoryId: string | null = null) {
  const { id: cardId } = await add(request, "cards", { name: "Azul", dates: { from: month(-1), closingDay: 31, dueDay: 10 } });
  await add(request, "expenses", { phrase: "", detail: "Auriculares", categoryId, date: now(), loadedAt: new Date().toISOString(), amount: { cents: pesos(90_000), currency: "ARS" }, payment: { method: "card", cardId }, installments: 3 });
  return cardId;
}
const NAMES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const named = (count: number) => NAMES[Number(month(count).slice(5)) - 1]!;

test("CRED-07, CRED-18, BUD-06 before saving a card purchase he sees when he pays it, and what goes against his rules", async ({ page, request }) => {
  // Given headphones in instalments, a limit of $70.000 and only purchases from $80.000
  await givenHeadphones(request);
  await add(request, "cards", { name: "Naranja" });
  await request.patch("/api/card-rules", { data: { version: 0, limitCents: pesos(70_000), largeCents: pesos(80_000) } });
  await open(page);
  const effect = page.locator("#effect");
  // When he writes a fridge in instalments of $50.000
  await page.locator("#phrase").fill("600 mil, heladera, ropa, 12 cuotas, tarjeta azul");
  // Then it warns him with the numbers of the spec, and lets him save
  await expect(effect).toContainText(`Con esta compra vas a pagar $80.000 de cuotas en ${named(1)}, ${named(2)} y ${named(3)}. Tu tope es $70.000.`);
  await expect(effect).toContainText(`Son 12 cuotas de $50.000. La primera vence el 10/${Number(month(1).slice(5))}.`);
  await expect(effect).not.toContainText("tu regla");
  await expect(page.getByRole("button", { name: "Guardar", exact: true })).toBeEnabled();
  // And a small one goes against the other rule, unless it is in dollars
  await page.locator("#phrase").fill("5 mil, medias, ropa, tarjeta azul");
  await expect(effect).toContainText("Va contra tu regla: con tarjeta, solo compras desde $80.000, en dólares o suscripciones.");
  await expect(effect).toContainText(`La pagás el 10/${Number(month(1).slice(5))}.`);
  await page.locator("#phrase").fill("5 dólares, medias, ropa, tarjeta azul");
  await expect(effect).not.toContainText("tu regla");
  // And with a card without dates, it asks for them (CRED-11)
  await page.locator("#phrase").fill("100 mil, campera, ropa, tarjeta naranja");
  await expect(effect).toContainText("No cuenta todavía: falta cuándo cierra y cuándo vence Naranja.");
});

test("BUD-17, BUD-22 a category shows what it has to pay this month, and what he bought with a card", async ({ page, request }) => {
  // Given a month in Ropa, trousers whose statement was due, and headphones he bought today
  const clothes = (await (await request.get("/api/categories")).json()).find(({ name }: { name: string }) => name === "Ropa").id;
  const cardId = await givenHeadphones(request, clothes);
  const old = new Date(Date.now() - 100 * 86_400_000).toISOString().slice(0, 10);
  await add(request, "expenses", { phrase: "", detail: "Pantalón", categoryId: clothes, date: old, loadedAt: new Date().toISOString(), amount: { cents: pesos(20_000), currency: "ARS" }, payment: { method: "card", cardId }, installments: 2 });
  const { id } = await add(request, "budgets", { startedOn: now(), salaryCents: pesos(1_000_000) });
  await request.patch(`/api/budgets/${id}`, { data: { version: 1, confirmed: true } });
  await open(page);
  // When he opens the category
  await page.getByRole("button", { name: "Mes", exact: true }).click();
  await page.locator("#plan > li", { hasText: "Ropa" }).getByRole("button").click();
  // Then there is each instalment he has to pay, and apart what he bought
  await expect(page.locator("#to-pay li", { hasText: "Pantalón" }).first()).toContainText("Cuota 1 de 2 · Azul · venció el");
  await expect(page.locator("#to-pay li", { hasText: "Pantalón" })).toHaveCount(2);
  await expect(page.locator("#with-card")).toContainText("Auriculares");
  await expect(page.locator("#expenses")).toContainText("Todavía no gastaste nada acá");
});

async function goToRecurring(page: Page) {
  await page.getByRole("button", { name: "Más", exact: true }).click();
  await page.getByRole("button", { name: "Gastos recurrentes" }).click();
}
const recurring = (page: Page, name: string) => page.locator("#recurring .item", { hasText: name });
const saveSheet = (page: Page) => page.locator("#sheet").getByRole("button", { name: "Guardar" }).click();

test("CRED-03, CRED-16 he adds a recurring expense, changes its amount from next month on, and stops it", async ({ page, request }) => {
  // Given a rent that he adds, first without saying how much
  await open(page);
  await goToRecurring(page);
  await page.getByRole("button", { name: "Agregar gasto recurrente" }).click();
  await page.getByLabel("¿Qué es?").fill("Alquiler");
  await saveSheet(page);
  await expect(page.locator("[data-error]")).toHaveText("Poné cuánto es por mes.");
  await page.getByLabel("Monto por mes").fill("300.000");
  await page.getByLabel("Categoría").selectOption({ label: "Ropa" });
  await page.getByLabel("Día en que vence").fill("10");
  await saveSheet(page);
  await expect(recurring(page, "Alquiler")).toContainText("Ropa · Mercado Pago, el 10");
  await expect(recurring(page, "Alquiler")).toContainText("$300.000");
  // When it goes up from next month on
  await recurring(page, "Alquiler").click();
  await page.getByLabel("Monto por mes").fill("350.000");
  await page.getByLabel("El monto, desde").selectOption(month(1));
  await saveSheet(page);
  // Then this month keeps the previous one
  await expect.poll(async () => (await (await request.get("/api/recurring")).json())[0].amounts).toHaveLength(2);
  await expect(recurring(page, "Alquiler")).toContainText("$300.000");
  // And one from this month that he added by mistake just goes
  await recurring(page, "Alquiler").click();
  await page.getByRole("button", { name: "Dar de baja" }).click();
  await page.getByRole("button", { name: "Ninguno, sacalo" }).click();
  await expect(page.locator("#recurring")).toContainText("Todavía no tenés ninguno");
  await expect(page.locator("#stopped")).toHaveCount(0);
});

test("CRED-03 he stops a recurring expense, saying which is the last one, and brings it back", async ({ page, request }) => {
  // Given a gym he has paid for two months
  const categoryId = (await (await request.get("/api/categories")).json()).find(({ name }: { name: string }) => name === "Ropa").id;
  await add(request, "recurring", { detail: "Gimnasio", categoryId, payment: { method: "account" }, currency: "ARS", fromMonth: month(-2), cents: pesos(20_000) });
  await open(page);
  await goToRecurring(page);
  await expect(recurring(page, "Gimnasio")).toContainText("sin fecha");
  // When he does not pay this month's
  await recurring(page, "Gimnasio").click();
  await page.getByRole("button", { name: "Dar de baja" }).click();
  await page.getByRole("button", { name: `El de ${named(-1)}` }).click();
  await expect(page.locator("#stopped")).toContainText(`El último fue el de ${named(-1)}`);
  // Then it can be brought back
  await page.getByRole("button", { name: "Volver a activar" }).click();
  await expect(recurring(page, "Gimnasio")).toBeVisible();
  await expect(page.locator("#stopped")).toHaveCount(0);
});

test("CRED-16 he marks an expense as recurring when he loads it, and undoing takes both out", async ({ page, request }) => {
  // Given an expense that repeats
  await open(page);
  await page.locator("#phrase").fill("12 mil, streaming, ropa");
  await page.getByLabel("Se repite cada mes").check();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  // Then today's counts by itself, and it repeats from the next month on, that same day
  await expect.poll(async () => (await request.get("/api/recurring")).json()).toMatchObject([{ detail: "Streaming", day: Number(now().slice(8)), fromMonth: month(1), amounts: [{ cents: pesos(12_000) }] }]);
  // And if he undoes it, none of the two stays
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.locator("#phrase")).toHaveValue("12 mil, streaming, ropa");
  const [{ untilMonth }] = await (await request.get("/api/recurring")).json();
  expect(untilMonth).toBe(month(0));
  await goToRecurring(page);
  await expect(page.locator("#recurring")).toContainText("Todavía no tenés ninguno");
});

test("CRED-14 he loads once the instalments of something he bought before Guita", async ({ page, request }) => {
  // Given a card with its dates
  await add(request, "cards", { name: "Azul", dates: { from: month(-1), closingDay: 31, dueDay: 10 } });
  await open(page);
  await goToCards(page);
  // When he says that 4 instalments of $50.000 are left
  await page.getByRole("button", { name: "Cargar cuotas de antes" }).click();
  await page.getByLabel("¿Qué compraste?").fill("Heladera");
  await page.getByLabel("¿Cuánto es cada cuota?").fill("50.000");
  await page.getByLabel("¿Cuántas te faltan?").fill("4");
  await page.getByLabel("Categoría").selectOption({ label: "Ropa" });
  await page.getByLabel("¿Cuándo pagás la próxima?").selectOption({ label: `Azul, el 10/${Number(month(1).slice(5))}` });
  await saveSheet(page);
  // Then each of the next 4 months has one
  await expect(page.locator("#installments li", { hasText: "$50.000" })).toHaveCount(4);
  // And undoing takes them out
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.locator("#installments")).toHaveCount(0);
});

test("CRED-14, CRED-16 what he pays for somebody else can go to Deuda, in instalments or every month", async ({ page, request }) => {
  // Given a card with its dates, and instalments on it that Ana has to give him back
  await add(request, "cards", { name: "Azul", dates: { from: month(-1), closingDay: 31, dueDay: 10 } });
  await open(page);
  await goToCards(page);
  await page.getByRole("button", { name: "Cargar cuotas de antes" }).click();
  await page.getByLabel("¿Qué compraste?").fill("Zapatillas de Ana");
  await page.getByLabel("¿Cuánto es cada cuota?").fill("20.000");
  await page.getByLabel("¿Cuántas te faltan?").fill("2");
  // When he chooses Deuda. Then they are saved, and the charges of the card are still not a choice
  await expect(page.getByLabel("Categoría").locator("option", { hasText: "Cargos de tarjeta" })).toHaveCount(0);
  await page.getByLabel("Categoría").selectOption({ label: "Deuda" });
  await page.getByLabel("¿Cuándo pagás la próxima?").selectOption({ label: `Azul, el 10/${Number(month(1).slice(5))}` });
  await saveSheet(page);
  await expect(page.locator("#installments li", { hasText: "$20.000" })).toHaveCount(2);
  const debt = (await (await request.get("/api/categories")).json()).find(({ role }: { role: string | null }) => role === "debt").id;
  const payments: { lines: { categoryId: string }[] }[] = await (await request.get("/api/payments")).json();
  expect(payments.flatMap(({ lines }) => lines.map(({ categoryId }) => categoryId))).toEqual([debt, debt]);
  // And a recurring expense can go there too
  await page.getByRole("button", { name: "Más", exact: true }).click();
  await page.getByRole("button", { name: "Gastos recurrentes" }).click();
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByLabel("Categoría").locator("option", { hasText: "Deuda" })).toHaveCount(1);
});

const payment = (page: Page, name: string) => page.locator("#payments > li", { hasText: name });
const goToDue = (page: Page) => page.getByRole("button", { name: "Vence", exact: true }).click();
/** That many days from today. */
const inDays = (count: number) => new Date(Date.parse(now()) + count * 86_400_000).toISOString().slice(0, 10);

test("VIEW-05, VIEW-09, CRED-08, CRED-17 Vence shows what is due by date, and he marks a payment and undoes it", async ({ page, request }) => {
  // Given a rent that was due and one without a date, in a month that has already started
  const categoryId = (await (await request.get("/api/categories")).json()).find(({ name }: { name: string }) => name === "Ropa").id;
  const { id } = await add(request, "budgets", { startedOn: now(), salaryCents: pesos(1_000_000) });
  await request.patch(`/api/budgets/${id}`, { data: { version: 1, confirmed: true } });
  const repeats = { categoryId, payment: { method: "account" }, currency: "ARS" };
  const { id: rent } = await add(request, "recurring", { ...repeats, detail: "Alquiler", day: Number(inDays(-1).slice(8)), fromMonth: inDays(-1).slice(0, 7), cents: pesos(300_000) });
  await request.patch(`/api/recurring/${rent}`, { data: { version: 1, untilMonth: inDays(-1).slice(0, 7) } });
  await open(page);
  await goToDue(page);
  // Then it says that it is late
  await expect(payment(page, "Alquiler")).toContainText("Vencido");
  await expect(page.locator(".hero")).toContainText("Falta 1 pago");
  await expect(page.locator(".hero .big")).toHaveText("$300.000");
  // When he pays it, and it was not the same as always
  await payment(page, "Alquiler").getByRole("button", { name: "Ya pagué" }).click();
  await expect(page.getByLabel("¿Cuándo lo pagaste?")).toHaveValue(now());
  await page.getByLabel("¿Cuánto fue?").fill("310.000");
  await page.getByRole("button", { name: "Marcar como pagado" }).click();
  // Then it counts in Mes, with that amount
  await expect(payment(page, "Alquiler")).toContainText("Pagado el");
  await expect(page.locator(".hero")).toContainText("Pagaste todo lo de");
  await page.getByRole("button", { name: "Mes", exact: true }).click();
  await expect(page.locator("#plan > li", { hasText: "Ropa" })).toContainText("$310.000");
  // And undoing it leaves it as it was
  await goToDue(page);
  await payment(page, "Alquiler").getByRole("button", { name: "Deshacer el pago" }).click();
  await expect(payment(page, "Alquiler")).toContainText("Vencido");
  await expect(page.locator(".hero .big")).toHaveText("$300.000");
});

test("CRED-04, CRED-05, CRED-06, CRED-12 the statement of a card: its purchases, its charges, and the dollars apart", async ({ page, request }) => {
  // Given headphones and something in dollars with Ana's card, for next month
  const cardId = await givenHeadphones(request);
  await request.patch(`/api/cards/${cardId}`, { data: { version: 1, owner: "Ana" } });
  await add(request, "expenses", { phrase: "", detail: "Juego", date: now(), loadedAt: new Date().toISOString(), amount: { cents: 1_000, currency: "USD" }, rate: { cents: pesos(1_500), source: "manual", day: now() }, payment: { method: "card", cardId } });
  await open(page);
  await goToDue(page);
  // When he looks at the next month
  await expect(page.locator("#ahead > li").first()).toContainText("$45.000");
  await expect(page.locator("#ahead > li").nth(1)).toContainText("$30.000");
  await page.locator("#ahead > li").first().getByRole("button").click();
  await expect(payment(page, "Pagarle a Ana, Azul").first()).toContainText("puede crecer");
  // Then he copies the taxes from the statement, and its total has them
  await payment(page, "Pagarle a Ana, Azul").filter({ hasNotText: "dólares" }).getByRole("button", { name: "Ver resumen" }).click();
  await expect(page.locator("#sheet")).toContainText("$30.000 en pesos y US$ 10");
  await expect(page.locator("#bought")).toContainText("cuota 1 de 3");
  await expect(page.locator("#bought > li")).toHaveCount(2);
  await page.getByLabel("Impuestos y cargos").fill("1.200");
  await saveSheet(page);
  await expect(payment(page, "Pagarle a Ana, Azul").filter({ hasNotText: "dólares" })).toContainText("$31.200");
  // And when he pays the dollars, he says how many pesos they cost
  await payment(page, "dólares").getByRole("button", { name: "Ya pagué" }).click();
  await expect(page.getByLabel(/Cuántos pesos te costaron los US\$ 10/)).toHaveValue("15.000");
  await page.getByLabel(/Cuántos pesos/).fill("15.500");
  await page.getByRole("button", { name: "Marcar como pagado" }).click();
  // Then it is of this month, because he paid it today
  await expect(payment(page, "dólares")).toHaveCount(0);
  await page.getByLabel("Mes", { exact: true }).selectOption({ index: 5 });
  await expect(payment(page, "dólares")).toContainText("$15.500");
});

test("BUD-24, CRED-19 at Cobré he says what he had already paid, and the rest goes to the new month", async ({ page, request }) => {
  // Given a month that started 20 days ago, with a rent, something in dollars and a gym that were due and he did not mark
  const categoryId = (await (await request.get("/api/categories")).json()).find(({ name }: { name: string }) => name === "Ropa").id;
  const { id } = await add(request, "budgets", { startedOn: inDays(-20), salaryCents: pesos(1_000_000) });
  await request.patch(`/api/budgets/${id}`, { data: { version: 1, confirmed: true } });
  for (const [detail, days, amount, currency] of [["Alquiler", -5, 300_000, "ARS"], ["Servidor", -5, 10, "USD"], ["Gimnasio", -4, 25_000, "ARS"]] as const) {
    const month = inDays(days).slice(0, 7);
    const { id: one } = await add(request, "recurring", { categoryId, payment: { method: "account" }, currency, detail, day: Number(inDays(days).slice(8)), fromMonth: month, cents: pesos(amount) });
    await request.patch(`/api/recurring/${one}`, { data: { version: 1, untilMonth: month } });
  }
  await open(page);
  await page.getByRole("button", { name: "Mes", exact: true }).click();
  // When he is paid
  await page.getByRole("button", { name: "Cobré" }).click();
  await page.getByRole("button", { name: /Mi sueldo/ }).click();
  await expect(page.locator("#late")).toContainText("¿Ya pagaste alguno de estos?");
  await expect(page.locator("#late").getByRole("checkbox")).toHaveCount(3);
  // Then he says that he had paid the rent and the dollars, with what they cost, and not the gym
  await expect(page.getByLabel(/Pesos que te costaron/)).toBeHidden();
  await page.getByLabel(/Alquiler/).check();
  await page.getByLabel(/Servidor/).check();
  await page.getByLabel("Pesos que te costaron los US$ 10").fill("15.500");
  await page.getByRole("button", { name: "Armar el mes" }).click();
  await page.getByRole("button", { name: /^Empezar / }).click();
  await expect(page.locator("#title")).toHaveText("Mes");
  // And the new month only has the gym, and the one that ended has the rent
  await goToDue(page);
  await expect(payment(page, "Gimnasio")).toContainText("Vencido");
  await expect(payment(page, "Alquiler")).toHaveCount(0);
  await page.getByLabel("Mes", { exact: true }).selectOption({ index: 6 });
  await expect(payment(page, "Alquiler")).toContainText("Pagado el");
  await expect(payment(page, "Servidor")).toContainText("$15.500");
});
