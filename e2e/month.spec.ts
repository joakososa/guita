// Mes on a phone (docs/specs/budget.md, docs/specs/views.md). Given-When-Then, against the TEST-ONLY server. Every name
// and amount is invented.

import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { asSomebodyNew as test, open } from "./screen";

/** That many days ago in Argentina. */
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
const short = (day: string) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;
const pesos = (amount: number) => amount * 100;

async function ok(answer: ReturnType<APIRequestContext["post"]>): Promise<{ id: string }> {
  const res = await answer;
  expect(res.ok(), await res.text()).toBe(true);
  return res.json() as Promise<{ id: string }>;
}
let ids: { outings: string; dates: string; friends: string; market: string };
test.beforeEach(async ({ request }) => {
  const category = async (name: string, color: string, parentId: string | null = null) => (await ok(request.post("/api/categories", { data: { name, color, parentId } }))).id;
  const outings = await category("Salidas", "#d6409f");
  ids = { outings, dates: await category("Citas", "#d6409f", outings), friends: await category("Amigos", "#d6409f", outings), market: await category("Súper", "#2f6fde") };
});

/** A month already started that many days ago. */
async function givenMonth(request: APIRequestContext, days: number, estimates: [string, number][] = [], more: object = {}) {
  const { id } = await ok(request.post("/api/budgets", { data: { startedOn: ago(days), salaryCents: pesos(1_000_000), ...more } }));
  for (const [categoryId, amount] of estimates) await ok(request.post(`/api/budgets/${id}/estimates`, { data: { categoryId, cents: pesos(amount) } }));
  return ok(request.patch(`/api/budgets/${id}`, { data: { version: 1, confirmed: true } }));
}
const spend = (request: APIRequestContext, categoryId: string, amount: number, days: number, more: object = {}) =>
  ok(request.post("/api/expenses", { data: { phrase: "", detail: "Algo", categoryId, date: ago(days), amount: { cents: pesos(amount), currency: "ARS" }, loadedAt: new Date().toISOString(), ...more } }));

const goToMonth = (page: Page) => page.getByRole("button", { name: "Mes", exact: true }).click();
const group = (page: Page, name: string) => page.locator("#plan > li", { hasText: name });
/** He writes it and goes on to the next one. */
async function write(page: Page, label: string, text: string) {
  const field = page.getByLabel(label, { exact: true });
  await field.fill(text);
  await field.blur();
}

test("BUD-01, BUD-03, BUD-11 the first month: he says how much he was paid, builds it and starts it", async ({ page }) => {
  // Given that he never started a month
  await open(page);
  await goToMonth(page);
  await expect(page.locator("#view")).toContainText("Todavía no empezaste ningún mes");
  // When he was paid $1.000.000 and shares it out as in the example of the spec
  await page.getByRole("button", { name: "Cobré" }).click();
  await page.getByLabel("¿Cuánto cobraste?").fill("1.000.000");
  await page.getByRole("button", { name: "Armar el mes" }).click();
  await write(page, "Ahorro", "200.000");
  await write(page, "Citas", "60.000");
  await write(page, "Amigos", "40.000");
  await write(page, "Súper", "240.000");
  // Then the category is the sum, and what is left is $460.000
  await expect(page.locator("[data-sum]", { hasText: "Salidas" })).toContainText("$100.000");
  await expect(page.locator("#foot")).toContainText("$460.000");
  await page.getByRole("button", { name: /^Empezar / }).click();
  // And when it starts, Mes shows what he planned
  await expect(page.locator("#title")).toHaveText("Mes");
  await expect(group(page, "Salidas")).toContainText("$0 de $100.000");
  await expect(page.locator(".hero")).toContainText("$460.000 sin repartir");
});

test("BUD-03 below zero it says how much to cut and does not start, and nothing is lost", async ({ page }) => {
  // Given a month being built
  await open(page);
  await goToMonth(page);
  await page.getByRole("button", { name: "Cobré" }).click();
  await page.getByLabel("¿Cuánto cobraste?").fill("100.000");
  await page.getByRole("button", { name: "Armar el mes" }).click();
  // When he plans more than he has, it says so while he writes
  await page.getByLabel("Súper", { exact: true }).fill("130.000");
  await expect(page.locator("#foot")).toContainText("Te faltan recortar $30.000");
  await expect(page.getByRole("button", { name: /^Empezar / })).toBeDisabled();
  await page.getByLabel("Súper", { exact: true }).blur();
  // Then he can leave and come back to it
  await page.getByRole("button", { name: "Volver" }).click();
  await page.getByRole("button", { name: /^Seguir armando/ }).click();
  await expect(page.getByLabel("Súper", { exact: true })).toHaveValue("130.000");
  // And with exactly zero it starts
  await write(page, "Súper", "100.000");
  await page.getByRole("button", { name: /^Empezar / }).click();
  await expect(group(page, "Súper")).toBeVisible();
});

test("BUD-02, BUD-10, BUD-19 the next month comes with suggestions and with what was left", async ({ page, request }) => {
  // Given a month where he spent $64.000 in Citas and nothing in Amigos
  await givenMonth(request, 31, [[ids.dates, 50_000], [ids.friends, 40_000]], { savingsCents: pesos(100_000) });
  await spend(request, ids.dates, 64_000, 20);
  await open(page);
  await goToMonth(page);
  // When he is paid again
  await page.getByRole("button", { name: /^Cobré/ }).click();
  await page.getByRole("button", { name: /^Mi sueldo/ }).click();
  await expect(page.getByLabel("¿Cuánto cobraste?")).toHaveValue("1.000.000");
  await page.getByRole("button", { name: "Armar el mes" }).click();
  // Then each one shows what it was and what it suggests
  await expect(page.locator("#lines li", { hasText: "Citas" }).last()).toContainText("estimaste $50.000");
  await expect(page.locator("#lines li", { hasText: "Citas" }).last()).toContainText("gastaste $64.000");
  await expect(page.getByLabel("Citas", { exact: true })).toHaveValue("64.000");
  await expect(page.getByLabel("Amigos", { exact: true })).toHaveValue("40.000");
  await expect(page.locator("#foot")).toContainText("$896.000");
  // And what was left is added only when he says so
  await expect(page.locator("#left-over")).toContainText("$836.000");
  await page.getByRole("button", { name: "Sumarlo" }).click();
  await expect(page.locator("#foot")).toContainText("$1.732.000");
});

test("BUD-07, BUD-08 while he builds it he can correct the day, and leave it", async ({ page, request }) => {
  // Given an expense of two days ago, after another month
  await givenMonth(request, 40, [[ids.market, 100_000]]);
  await spend(request, ids.market, 5_000, 2);
  await open(page);
  await goToMonth(page);
  await page.getByRole("button", { name: /^Cobré/ }).click();
  await page.getByRole("button", { name: /^Mi sueldo/ }).click();
  await page.getByRole("button", { name: "Armar el mes" }).click();
  await expect(page.getByLabel("Súper", { exact: true })).toHaveValue("5.000");
  // When he says that he was paid three days ago
  await page.getByRole("textbox", { name: "¿Qué día?" }).fill(ago(3));
  await page.getByRole("textbox", { name: "¿Qué día?" }).blur();
  // Then the expense is no longer of the previous month
  await expect(page.locator("#lines li", { hasText: "Súper" })).toContainText("gastaste $0");
  // And if he had not been paid, he takes it out and the month goes on; and he can undo that too
  await page.getByRole("button", { name: "Descartar este mes" }).click();
  await expect(group(page, "Súper")).toContainText("$5.000 de $100.000");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: /^Seguir armando/ })).toBeVisible();
});

test("VIEW-04, BUD-05 each category has its bar, how much is left and where it should be today", async ({ page, request }) => {
  // Given a month in its 10th day: Súper is fast, Salidas went over, and there is something without an estimate
  await givenMonth(request, 9, [[ids.market, 300_000], [ids.dates, 20_000]], { savingsCents: pesos(200_000) });
  await spend(request, ids.market, 200_000, 3);
  await spend(request, ids.dates, 25_000, 3);
  await spend(request, ids.friends, 5_000, 3);
  await spend(request, ids.market, 90_000, 3, { payment: { method: "card" } });
  await open(page);
  await goToMonth(page);
  // Then at the top there is what he spent of what he planned
  await expect(page.locator(".hero .big")).toHaveText("$230.000");
  for (const text of ["usados de $320.000", "Quedan $90.000", "$1.000.000 cobré", "$200.000 al ahorro", "$0 en tarjetas", "$480.000 sin repartir"]) await expect(page.locator(".hero")).toContainText(text);
  // And each category says how it goes, with a text besides the bar
  await expect(group(page, "Súper")).toContainText("quedan $100.000");
  await expect(group(page, "Súper")).toContainText("vas rápido");
  await expect(group(page, "Súper")).toContainText("$200.000 de $300.000");
  await expect(group(page, "Salidas")).toContainText("te pasaste $10.000");
  await expect(group(page, "Súper").locator(".bar u")).toBeVisible();
  // And above them it says what each part of a bar is, only of the parts that are there
  await expect(page.locator("#key li")).toHaveText(["lo que gastaste", "lo que te queda", "lo que te pasaste", "donde deberías ir hoy"]);
  // BUD-17: what went to the card does not add up yet, and it says when it will
  await expect(page.locator("#view")).toContainText("Lo que comprás con tarjeta cuenta en el mes en que lo pagás");
});

/** A purchase whose statement, in 2 instalments, was already due: he has to pay the first ones now. */
async function givenCardPurchase(request: APIRequestContext, categoryId: string, amount: number) {
  const day = ago(70);
  const { id: cardId } = await ok(request.post("/api/cards", { data: { name: "Azul", dates: { from: day.slice(0, 7), closingDay: 25, dueDay: 5 } } }));
  await spend(request, categoryId, amount, 70, { detail: "Zapatillas", payment: { method: "card", cardId } });
}

test("BUD-20, BUD-21, BUD-22 what he has to pay with the card is inside each category, apart from what he spent", async ({ page, request }) => {
  // Given $30.000 of a card to pay, and that he is building his first month
  await givenCardPurchase(request, ids.friends, 30_000);
  await ok(request.post("/api/budgets", { data: { startedOn: ago(9), salaryCents: pesos(1_000_000) } }));
  await open(page);
  await goToMonth(page);
  await page.getByRole("button", { name: /^Seguir armando/ }).click();
  // Then it is already suggested, and it says how much he pays of cards without subtracting it again
  await expect(page.getByLabel("Amigos", { exact: true })).toHaveValue("30.000");
  await expect(page.locator("#lines .item", { hasText: "Amigos" })).toContainText("a pagar $30.000");
  await expect(page.locator("#cards")).toContainText("$30.000");
  await expect(page.locator("#foot")).toContainText("$970.000");
  // When he estimates $100.000 and starts it, and spends $10.000 more
  await write(page, "Amigos", "100.000");
  await page.getByRole("button", { name: /^Empezar / }).click();
  await expect(page.locator("#title")).toHaveText("Mes");
  await spend(request, ids.friends, 10_000, 1);
  await page.reload();
  await goToMonth(page);
  // Then the two are apart, and what is left has both subtracted
  await expect(group(page, "Salidas")).toContainText("quedan $60.000");
  await expect(group(page, "Salidas")).toContainText("$10.000 de $100.000, y $30.000 a pagar");
  await expect(page.locator("#key li")).toHaveText(["lo que gastaste", "lo que falta pagar", "lo que te queda", "donde deberías ir hoy"]);
  await expect(page.locator(".hero")).toContainText("usados de $100.000, y $30.000 a pagar");
  await expect(page.locator(".hero")).toContainText("$30.000 en tarjetas");
  await expect(page.locator("#incomes")).toContainText("Ya está adentro de tus categorías");
});

test("BUD-05 without connection it shows the last month it knew", async ({ page, request, context }) => {
  // Given a month that was on the phone
  await givenMonth(request, 5, [[ids.market, 300_000]]);
  await spend(request, ids.market, 12_000, 4, { detail: "Verduras" });
  await open(page);
  await goToMonth(page);
  await expect(group(page, "Súper")).toBeVisible();
  // When the connection goes and he opens it again
  await context.setOffline(true);
  await page.getByRole("button", { name: "Cargar", exact: true }).click();
  await goToMonth(page);
  // Then it is still there
  await expect(group(page, "Súper")).toContainText("$12.000 de $300.000");
  // And so are its expenses, also the ones of the previous calendar month
  await group(page, "Súper").getByRole("button").click();
  await expect(page.locator("#expenses")).toContainText("Verduras");
});

test("VIEW-04, BUD-05, BUD-17 a category shows its sub-categories and its expenses, and he can correct one", async ({ page, request }) => {
  // Given expenses in two sub-categories, one of them with a card, and one from before the month
  await givenMonth(request, 9, [[ids.dates, 60_000], [ids.friends, 40_000]]);
  await spend(request, ids.dates, 21_000, 3, { detail: "Cena" });
  await spend(request, ids.friends, 90_000, 2, { detail: "Entradas", payment: { method: "card" } });
  await spend(request, ids.dates, 7_000, 12, { detail: "Cine" });
  await open(page);
  await goToMonth(page);
  // When he touches the category
  await group(page, "Salidas").getByRole("button").click();
  // Then he sees what is inside, and only what he spent in this month
  await expect(page.locator("#title")).toHaveText("Salidas");
  await expect(page.locator("#inside > li", { hasText: "Citas" })).toContainText("$21.000 de $60.000");
  await expect(page.locator("#inside > li", { hasText: "Amigos" })).toContainText("$0 de $40.000");
  await expect(page.locator("#expenses > li")).toHaveCount(1);
  await expect(page.locator("#expenses")).toContainText("Cena");
  await expect(page.locator("#with-card")).toContainText("Entradas");
  await expect(page.locator("#view")).toContainText("Cada una cuenta en el mes en que la pagás");
  // And when he corrects an expense, he comes back to its category with the new numbers
  await page.getByRole("button", { name: /Cena/ }).click();
  await page.locator(".fact", { hasText: "Categoría" }).click();
  await page.locator("#sheet").getByRole("button", { name: /Amigos/ }).click();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator("#title")).toHaveText("Salidas");
  await expect(page.locator("#inside > li", { hasText: "Amigos" })).toContainText("$21.000 de $40.000");
  await expect(page.locator("#inside > li", { hasText: "Citas" })).toContainText("$0 de $60.000");
});

test("BUD-04, BUD-05 he adjusts a sub-category from now on, with its reason, and the original plan stays", async ({ page, request }) => {
  // Given Citas with $60.000
  const { id } = await givenMonth(request, 9, [[ids.dates, 60_000], [ids.friends, 40_000]]);
  await open(page);
  await goToMonth(page);
  await group(page, "Salidas").getByRole("button").click();
  // When he raises it to $90.000 from now on
  await page.locator("#inside").getByRole("button", { name: /Citas/ }).click();
  await expect(page.getByLabel("¿Cuánto planeás gastar este mes?")).toHaveValue("60.000");
  await page.getByLabel("¿Cuánto planeás gastar este mes?").fill("90.000");
  await page.getByLabel("Motivo").fill("Un aniversario");
  await page.getByLabel(/De acá en adelante/).check();
  await page.getByRole("button", { name: "Guardar" }).click();
  // Then both plans are there, in the sub-category and in its category
  const dates = page.locator("#inside > li", { hasText: "Citas" });
  for (const text of ["$0 de $90.000", "plan original $60.000", "Un aniversario"]) await expect(dates).toContainText(text);
  await expect(page.locator(".hero")).toContainText("$130.000");
  await expect(page.locator(".hero")).toContainText("$100.000 plan original");
  // And it is what the next month suggests
  const budget = await (await request.get(`/api/budgets/${id}`)).json();
  const outings = budget.lines.find((line: { categoryId: string }) => line.categoryId === ids.outings);
  expect(outings.inside.find((line: { categoryId: string }) => line.categoryId === ids.dates).ongoing).toBe(pesos(90_000));
});

test("BUD-04 he adds an estimate where there was none", async ({ page, request }) => {
  // Given a month without anything in Súper
  await givenMonth(request, 9, [[ids.dates, 60_000]]);
  await open(page);
  await goToMonth(page);
  await expect(group(page, "Súper")).toHaveCount(0);
  // When he looks for it among the ones he did not use
  await page.locator("#unused").getByRole("button", { name: /Súper/ }).click();
  await page.getByRole("button", { name: "Agregar estimado" }).click();
  // Then something that is not an amount is not saved
  await page.getByLabel("¿Cuánto planeás gastar este mes?").fill("mucho");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator("#sheet [data-error]")).toBeVisible();
  // And with an amount it is in his budget
  await page.getByLabel("¿Cuánto planeás gastar este mes?").fill("50.000");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator(".hero")).toContainText("$50.000");
  await goToMonth(page);
  await expect(group(page, "Súper")).toContainText("$0 de $50.000");
});

test("BUD-16 what is paid all at once stops saying that he is going fast", async ({ page, request }) => {
  // Given Súper going fast
  await givenMonth(request, 2, [[ids.market, 100_000]]);
  await spend(request, ids.market, 90_000, 1);
  await open(page);
  await goToMonth(page);
  await expect(group(page, "Súper")).toContainText("vas rápido");
  await group(page, "Súper").getByRole("button").click();
  await expect(page.locator("#view")).toContainText("Para hoy deberías ir por");
  // When he says that it is paid all at once
  await page.getByRole("button", { name: "Ajustar" }).click();
  await page.getByLabel(/Se paga de una vez/).check();
  await page.getByRole("button", { name: "Guardar" }).click();
  // Then neither the warning nor the mark are there, and it is not an adjustment
  await expect(page.locator("#view")).not.toContainText("Para hoy deberías ir por");
  await goToMonth(page);
  await expect(group(page, "Súper")).toContainText("$90.000 de $100.000");
  await expect(group(page, "Súper")).not.toContainText("vas rápido");
  await expect(group(page, "Súper").locator(".bar u")).toHaveCount(0);
});

test("VIEW-06 where he spends the most, compared with the previous month", async ({ page, request }) => {
  // Given two months: this one with more in Salidas and less in Súper
  await givenMonth(request, 35, [[ids.market, 300_000]]);
  await spend(request, ids.market, 80_000, 20);
  await spend(request, ids.dates, 30_000, 20);
  await givenMonth(request, 5, [[ids.market, 300_000]]);
  await spend(request, ids.market, 60_000, 2);
  await spend(request, ids.dates, 90_000, 2);
  await spend(request, ids.friends, 50_000, 2);
  await open(page);
  await goToMonth(page);
  // When he asks where he spends the most
  await page.getByRole("button", { name: "Dónde gasto más" }).click();
  // Then they go from more to less, each one with its part and what changed
  await expect(page.locator("#top > li")).toHaveCount(2);
  await expect(page.locator("#view")).toContainText("Sin contar deudas ni ahorro: $200.000");
  for (const text of ["Salidas", "$140.000", "70% del total", /\$110\.000 más que en/, "Citas $90.000", "Amigos $50.000"]) await expect(page.locator("#top > li").first()).toContainText(text);
  for (const text of ["Súper", "$60.000", "30% del total", /\$20\.000 menos que en/]) await expect(page.locator("#top > li").last()).toContainText(text);
  // And touching one shows its expenses
  await page.locator("#top > li").first().getByRole("button").click();
  await expect(page.locator("#title")).toHaveText("Salidas");
  await expect(page.locator("#expenses > li")).toHaveCount(2);
});

test("VIEW-02 what did not go as planned: over, without an estimate and adjusted", async ({ page, request }) => {
  // Given one of each
  const { id } = await givenMonth(request, 5, [[ids.dates, 60_000], [ids.market, 100_000]]);
  await spend(request, ids.dates, 75_000, 2);
  await spend(request, ids.friends, 12_000, 2);
  await ok(request.post(`/api/budgets/${id}/estimates`, { data: { categoryId: ids.market, cents: pesos(130_000), reason: "Cosas para la casa" } }));
  await open(page);
  await goToMonth(page);
  // When he looks at the deviations
  await page.getByRole("button", { name: "Desviaciones" }).click();
  // Then each one is in its place, by sub-category
  await expect(page.locator("#over > li")).toHaveCount(1);
  for (const text of ["Citas", "$75.000 de $60.000", "$15.000 de más"]) await expect(page.locator("#over")).toContainText(text);
  await expect(page.locator("#unplanned > li")).toHaveCount(1);
  for (const text of ["Amigos", "$12.000"]) await expect(page.locator("#unplanned")).toContainText(text);
  await expect(page.locator("#adjusted > li")).toHaveCount(1);
  for (const text of ["Súper", "Cosas para la casa", "$100.000 → $130.000"]) await expect(page.locator("#adjusted")).toContainText(text);
});

test("VIEW-07 he sees a past month, and correcting one of its expenses changes its numbers", async ({ page, request }) => {
  // Given a month that ended
  await givenMonth(request, 35, [[ids.market, 300_000]]);
  await spend(request, ids.market, 80_000, 20, { detail: "Compra grande" });
  await givenMonth(request, 5, [[ids.market, 200_000]]);
  await open(page);
  await goToMonth(page);
  // When he chooses it
  await page.getByLabel("Mes", { exact: true }).selectOption({ index: 1 });
  // Then he sees how it ended, without what is only for the current one
  await expect(group(page, "Súper")).toContainText("$80.000 de $300.000");
  await expect(group(page, "Súper")).toContainText("sobraron $220.000");
  await expect(page.locator(".hero")).toContainText("sobraron");
  await expect(page.locator("#view .bar u")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cobré" })).toHaveCount(0);
  // And its category has its expenses, but its plan is not adjusted any more
  await group(page, "Súper").getByRole("button").click();
  await expect(page.locator("#expenses")).toContainText("Compra grande");
  await expect(page.getByRole("button", { name: "Ajustar" })).toHaveCount(0);
  // And when he takes that expense out, the month changes
  await page.getByRole("button", { name: /Compra grande/ }).click();
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(page.locator(".hero .big")).toHaveText("$0");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await expect(group(page, "Súper")).toContainText("$0 de $300.000");
});

test("BUD-18 another income is added to the month without closing it, and he shares it out", async ({ page, request }) => {
  // Given a month with nothing left to share out
  await givenMonth(request, 9, [[ids.market, 800_000]], { savingsCents: pesos(200_000) });
  await open(page);
  await goToMonth(page);
  await expect(page.locator(".hero")).toContainText("$0 sin repartir");
  // When he is paid $500.000 of bonus
  await page.getByRole("button", { name: "Cobré" }).click();
  await page.getByRole("button", { name: /^Otro ingreso/ }).click();
  await page.getByLabel("¿Cuánto?").fill("500.000");
  await page.getByLabel("¿Qué fue?").fill("Aguinaldo");
  await page.getByRole("button", { name: "Guardar" }).click();
  // Then it is the same month, with more to share out
  await expect(page.locator(".hero")).toContainText("$1.500.000 cobré");
  await expect(page.locator(".hero")).toContainText("$500.000 sin repartir");
  await expect(page.locator("#incomes > li", { hasText: "Aguinaldo" })).toContainText("$500.000");
  // And he puts $300.000 in savings
  await page.locator("#incomes").getByRole("button", { name: /Ahorro/ }).click();
  await page.getByLabel("Ahorro", { exact: true }).fill("500.000");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator(".hero")).toContainText("$500.000 al ahorro");
  await expect(page.locator(".hero")).toContainText("$200.000 sin repartir");
});

test("BUD-18 he corrects another income and takes it out, and can undo that", async ({ page, request }) => {
  // Given a month with a bonus
  const { id } = await givenMonth(request, 9);
  await ok(request.post(`/api/budgets/${id}/incomes`, { data: { cents: pesos(500_000), date: ago(2), detail: "Aguinaldo" } }));
  await open(page);
  await goToMonth(page);
  // When he corrects it
  await page.locator("#incomes").getByRole("button", { name: /Aguinaldo/ }).click();
  await expect(page.getByLabel("¿Cuánto?")).toHaveValue("500.000");
  await page.getByLabel("¿Cuánto?").fill("450.000");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator(".hero")).toContainText("$1.450.000 cobré");
  // And takes it out
  await page.locator("#incomes").getByRole("button", { name: /Aguinaldo/ }).click();
  await page.getByRole("button", { name: "Sacar este ingreso" }).click();
  await expect(page.locator(".hero")).toContainText("$1.000.000 cobré");
  // Then he can bring it back
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.locator(".hero")).toContainText("$1.450.000 cobré");
});

test("BUD-07, BUD-08 once started, he corrects the day he was paid, and undoes a Cobré by mistake", async ({ page, request }) => {
  // Given two months, and an expense of four days ago that is still in the first one
  await givenMonth(request, 40, [[ids.market, 100_000]]);
  await givenMonth(request, 2, [[ids.market, 200_000]]);
  await spend(request, ids.market, 15_000, 4);
  await open(page);
  await goToMonth(page);
  await expect(group(page, "Súper")).toContainText("$0 de $200.000");
  // When he says that he was paid five days ago
  await page.locator("#incomes").getByRole("button", { name: /Sueldo/ }).click();
  await page.getByLabel("¿Qué día?").fill(ago(5));
  await page.getByRole("button", { name: "Guardar" }).click();
  // Then that expense moves to this month
  await expect(group(page, "Súper")).toContainText("$15.000 de $200.000");
  // And a day before the previous month is refused, saying why
  await page.locator("#incomes").getByRole("button", { name: /Sueldo/ }).click();
  await page.getByLabel("¿Qué día?").fill(ago(50));
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator("#sheet [data-error]")).toContainText("Tiene que ser después del");
  // And if it was a mistake, he undoes it and the previous month goes on with everything
  await page.getByRole("button", { name: "Deshacer este Cobré" }).click();
  await expect(group(page, "Súper")).toContainText("$15.000 de $100.000");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(group(page, "Súper")).toContainText("$15.000 de $200.000");
});

test("VIEW-08, BUD-09 Días shows his months, and calendar ones before the first", async ({ page, request }) => {
  // Given two months, with an expense at each side of the last payday, and one before the first
  await givenMonth(request, 40);
  await givenMonth(request, 10);
  await spend(request, ids.market, 5_000, 3, { detail: "Verduras" });
  await spend(request, ids.market, 9_000, 11, { detail: "Carne" });
  await spend(request, ids.market, 7_000, 41, { detail: "Pan" });
  await open(page);
  // When he goes to Días, he sees the month that is open
  await page.getByRole("button", { name: "Días", exact: true }).click();
  await expect(page.locator("#days > li")).toHaveCount(1);
  await expect(page.locator("#days")).toContainText("Verduras");
  await expect(page.locator(".axis")).toContainText(short(ago(10)));
  // Then the previous one ends the day before the last payday
  await page.getByLabel("Mes", { exact: true }).selectOption({ index: 1 });
  await expect(page.locator("#days")).toContainText("Carne");
  await expect(page.locator("#days > li")).toHaveCount(1);
  await expect(page.locator(".axis")).toHaveText(`${short(ago(40))}${short(ago(11))}`);
  // And before the first payday, the calendar month up to that day
  await page.getByLabel("Mes", { exact: true }).selectOption({ index: 2 });
  await expect(page.locator("#days")).toContainText("Pan");
  await expect(page.locator(".axis")).toContainText(short(ago(41)));
});

test("BUD-06 before saving an expense he sees how he goes in its sub-category", async ({ page, request }) => {
  // Given $21.000 spent of $60.000 in Citas, in the 10th day
  await givenMonth(request, 9, [[ids.dates, 60_000], [ids.friends, 40_000]]);
  await spend(request, ids.dates, 21_000, 3);
  await open(page);
  // When he writes another one
  await page.locator("#phrase").fill("14 mil, cena, citas");
  // Then it says how it would be with this one
  const effect = page.locator("#effect");
  for (const text of ["Citas", "Con esto vas $35.000 de $60.000", "Quedan $25.000", "Para hoy deberías ir por", "Vas rápido"]) await expect(effect).toContainText(text);
  await expect(effect.locator(".bar u")).toBeVisible();
  // And if it does not fit, by how much
  await page.locator("#phrase").fill("50 mil, cena, citas");
  await expect(effect).toContainText("Te pasás por $11.000");
  // And without an estimate it says so
  await page.locator("#phrase").fill("5 mil, verdura, súper");
  await expect(effect).toContainText("No estimaste nada este mes. Con esto vas $5.000.");
});

test("BUD-06, BUD-17 what goes with a card or in another month does not use this budget", async ({ page, request }) => {
  // Given a month
  await givenMonth(request, 3, [[ids.dates, 60_000]]);
  await open(page);
  // When it is with a card, it does not say how he goes until he says which one
  await page.locator("#phrase").fill("14 mil, cena, citas, con tarjeta");
  await expect(page.locator(".fact", { hasText: "Forma de pago" })).toContainText("¿Con qué tarjeta?");
  await expect(page.locator("#effect")).toHaveCount(0);
  // And when it is from before he was paid, there is nothing to say
  await page.locator("#phrase").fill("14 mil, cena, citas");
  await expect(page.locator("#effect .bar")).toHaveCount(1);
  await page.locator(".fact", { hasText: "Fecha" }).click();
  await page.locator("#sheet input").fill(ago(5));
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.locator("#effect")).toHaveCount(0);
});

test("BUD-06, LOAD-07 what was not sent yet also counts, in the bar and in Mes", async ({ page, request, context }) => {
  // Given a month on the phone, without connection
  await givenMonth(request, 9, [[ids.dates, 60_000]]);
  await open(page);
  await context.setOffline(true);
  // When he loads one and writes another
  await page.locator("#phrase").fill("14 mil, cena, citas");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.locator("#phrase").fill("6 mil, cine, citas");
  // Then the second one knows about the first
  await expect(page.locator("#effect")).toContainText("Con esto vas $20.000 de $60.000");
  await goToMonth(page);
  await expect(group(page, "Salidas")).toContainText("$14.000 de $60.000");
  // And when it is sent, it is not counted twice
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => (await (await request.get(`/api/expenses?month=${ago(0).slice(0, 7)}`)).json()).length).toBe(1);
  await page.getByRole("button", { name: "Cargar", exact: true }).click();
  await page.locator("#phrase").fill("6 mil, cine, citas");
  await expect(page.locator("#effect")).toContainText("Con esto vas $20.000 de $60.000");
});
