// Más on a phone (docs/specs/categories.md, cards.md, learning.md, download.md). Given-When-Then, against the TEST-ONLY
// server. Every name and amount is invented.

import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { fact, givenLists, load, open, say, sent, today, unique } from "./screen";

const goTo = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Más", exact: true }).click();
  await page.getByRole("button", { name }).click();
};
const nameIt = async (page: Page, name: string) => {
  await page.getByLabel("Nombre").fill(name);
  await page.getByRole("button", { name: "Listo" }).click();
};
/** As if he had just begun: until he adds the first category, he has only the two that always exist. */
async function givenNoCategories(page: Page) {
  let hasAdded = false;
  await page.route("**/api/categories", async (route) => {
    if (route.request().method() === "POST") hasAdded = true;
    if (hasAdded) return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: (await response.json()).filter(({ role }: { role: string | null }) => role) });
  });
}

test("CAT-01 the first time he adjusts the proposed categories before starting", async ({ page, request }) => {
  // Given that he has no categories
  const mine = unique("Mascotas");
  await givenNoCategories(page);
  await open(page);
  await expect(page.locator("#title")).toHaveText("Categorías");
  const proposed = page.locator("#categories > li");
  const count = await proposed.count();
  // When he takes one out, changes the name of another one, adds his own and starts
  await page.getByRole("button", { name: "Sacar Feria" }).click();
  await page.locator("#categories").getByRole("button", { name: "Regalos", exact: true }).click();
  await nameIt(page, mine);
  await page.getByRole("button", { name: "Agregar otra" }).click();
  await nameIt(page, "supér"); // it is already there, with another accent
  await expect(page.locator("#sheet")).toContainText("Ya tenés “Súper”.");
  await nameIt(page, `${mine} dos`);
  await expect(proposed).toHaveCount(count);
  await page.getByRole("button", { name: `Empezar con estas ${count}` }).click();
  // Then he is in Cargar, and those are his categories
  await expect(page.locator("#title")).toHaveText("Cargar");
  const names = (await (await request.get("/api/categories")).json()).map(({ name }: { name: string }) => name);
  expect(names).toEqual(expect.arrayContaining(["Súper", "Transporte", mine, `${mine} dos`, "Deuda", "Cargos de tarjeta"]));
  expect(names).not.toContain("Feria");
});

test("CAT-01 if the connection fails in the middle, touching again adds only the missing ones", async ({ page, request }) => {
  // Given that the third category does not arrive
  await givenNoCategories(page);
  let posts = 0;
  await page.route("**/api/categories", (route) => (route.request().method() === "POST" && ++posts === 3 ? route.abort() : route.fallback()));
  await open(page);
  await page.getByRole("button", { name: "Sacar Feria" }).click();
  // When he touches, and then touches again
  const begin = page.getByRole("button", { name: /^Empezar con/ });
  await begin.click();
  await expect(page.locator("#notice")).toBeVisible();
  await expect(page.locator("#title")).toHaveText("Categorías");
  await begin.click();
  // Then they are all there, once
  await expect(page.locator("#title")).toHaveText("Cargar");
  const names = (await (await request.get("/api/categories")).json()).map(({ name }: { name: string }) => name);
  expect(names.filter((name: string) => name === "Transporte")).toHaveLength(1);
  expect(names).toContain("Casa");
});

test("CAT-01, CAT-10 the first time he can paste his list instead", async ({ page, request }) => {
  // Given that he has no categories
  const [out, friends, alone] = ["Paseos", "Primos", "Mudanza"].map(unique);
  await givenNoCategories(page);
  await open(page);
  // When he pastes his list, first with something repeated
  await page.getByRole("button", { name: "Pegar mi lista" }).click();
  await page.getByLabel("Lista").fill(`${out}: ${friends}\n${friends}`);
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.locator("#sheet")).toContainText(`“${friends}” está dos veces.`);
  await page.getByLabel("Lista").fill(`${out}: ${friends}\n${alone}`);
  await page.getByRole("button", { name: "Listo" }).click();
  // Then that is the list, he starts with it, and each one is in its place
  await expect(page.locator("#categories .inside")).toHaveText(new RegExp(friends!));
  await page.getByRole("button", { name: "Empezar con estas 3" }).click();
  await expect(page.locator("#title")).toHaveText("Cargar");
  const categories = await (await request.get("/api/categories")).json();
  const byName = (name?: string) => categories.find((one: { name: string }) => one.name === name);
  expect(byName(friends).parentId).toBe(byName(out).id);
  expect(byName(alone).parentId).toBeNull();
});

test.describe("with his lists", () => {
  test.beforeEach(async ({ request, page }) => {
    await givenLists(request);
    await open(page);
  });

  test("CAT-03, CAT-04, CAT-05 he adds a category, changes it, archives it and brings it back", async ({ page }) => {
    // Given a category that he adds and an expense in it
    const name = unique("Plantas");
    await goTo(page, "Categorías");
    await page.getByRole("button", { name: "Agregar categoría" }).click();
    await nameIt(page, name);
    await expect(page.locator("#categories .item", { hasText: name })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar" }).click();
    await load(page, `5 mil maceta, ${name}`);
    await sent(today(page, `${name} ·`).first());
    // When he changes its name and its colour
    await goTo(page, "Categorías");
    await page.locator("#categories .item", { hasText: name }).click();
    await page.getByLabel("Color 9", { exact: true }).check();
    await nameIt(page, `${name} y flores`);
    await page.getByRole("button", { name: "Cerrar" }).click();
    // Then its expense shows both
    const expense = today(page, `${name} y flores`).first();
    await expect(expense.locator(".dot")).toHaveCSS("background-color", "rgb(141, 110, 79)");
    // And when he archives it, it is no longer offered, and the expense keeps it
    await goTo(page, "Categorías");
    await page.locator("#categories .item", { hasText: name }).click();
    await page.getByRole("button", { name: "Archivar" }).click();
    await expect(page.locator("#archived")).toContainText(name);
    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect(expense).toBeVisible();
    await say(page, "3 mil algo");
    await fact(page, "Categoría").click();
    await expect(page.locator("#sheet")).toContainText("Amigos");
    await expect(page.locator("#sheet")).not.toContainText(name);
    await page.keyboard.press("Escape");
    // And he can use it again
    await goTo(page, "Categorías");
    await page.locator("#archived .item", { hasText: name }).getByRole("button", { name: "Volver a usar" }).click();
    await expect(page.locator("#categories")).toContainText(name);
  });

  test("CAT-05, CAT-06 a repeated name is refused, and the two that always exist cannot be archived", async ({ page }) => {
    // Given his categories
    await goTo(page, "Categorías");
    // When he adds one that is already there, written in another way
    await page.getByRole("button", { name: "Agregar categoría" }).click();
    await nameIt(page, "SUPER");
    // Then the app says which one it is
    await expect(page.locator("#sheet")).toContainText("Ya tenés “Súper”.");
    await page.getByRole("button", { name: "Cancelar" }).click();
    // And Deuda has no way to be archived
    await page.locator("#categories .item", { hasText: "Deuda" }).click();
    await expect(page.locator("#sheet")).toContainText("Cambiar categoría");
    await expect(page.getByRole("button", { name: "Archivar" })).toHaveCount(0);
  });

  test("CAT-07, CAT-09 he adds a sub-category with a key word, and saying it takes the expense there", async ({ page }) => {
    // Given a category
    const [out, dates, nick] = ["Paseos", "Encuentros", "Pepi"].map(unique);
    await goTo(page, "Categorías");
    await page.getByRole("button", { name: "Agregar categoría" }).click();
    await nameIt(page, out!);
    // When he adds a sub-category with a key word
    await page.locator("#categories .item", { hasText: out }).click();
    await page.getByRole("button", { name: "Agregar una sub-categoría" }).click();
    await expect(page.getByLabel("Dentro de").locator("option:checked")).toHaveText(out!);
    await expect(page.locator("#sheet .colors")).toBeHidden();
    await page.getByLabel("Palabras clave").fill(`${nick}, otra cosa ${nick}`);
    await nameIt(page, dates!);
    await expect(page.locator("#categories .inside", { hasText: dates })).toContainText(nick!);
    // Then saying it takes the expense there, with its category in sight
    await page.getByRole("button", { name: "Cerrar" }).click();
    await say(page, `30 mil merienda con ${nick}`);
    await expect(fact(page, "Categoría")).toContainText(`${out} › ${dates}`);
    await expect(fact(page, "Categoría")).toContainText("por palabra clave");
    // And he can choose the category itself
    await fact(page, "Categoría").click();
    await page.locator("#sheet").getByRole("button", { name: out, exact: true }).click();
    await expect(fact(page, "Categoría")).not.toContainText(dates!);
    // And another category cannot have that word
    await goTo(page, "Categorías");
    await page.locator("#categories .item", { hasText: "Amigos" }).first().click();
    await page.getByLabel("Palabras clave").fill(nick!);
    await page.getByRole("button", { name: "Listo" }).click();
    await expect(page.locator("#sheet")).toContainText(`“${nick}” ya es una palabra clave de ${dates}.`);
  });

  test("CAT-07, CAT-10 a pasted list adds what is missing and moves what he had; archiving takes everything inside", async ({ page }) => {
    // Given a category
    const [out, friends, family] = ["Paseos", "Primos", "Tíos"].map(unique);
    await goTo(page, "Categorías");
    await page.getByRole("button", { name: "Agregar categoría" }).click();
    await nameIt(page, friends!);
    await expect(page.locator("#categories")).toContainText(friends!);
    // When he pastes a list where it is inside a new one
    await page.getByRole("button", { name: "Pegar una lista" }).click();
    await page.getByLabel("Lista").fill(`${out}: ${friends}, ${family}`);
    await page.getByRole("button", { name: "Listo" }).click();
    // Then both are inside
    const group = page.locator("#categories > li", { hasText: out });
    await expect(group.locator(".inside li")).toHaveCount(2);
    // And archiving the category takes them, and undoing brings them back
    await group.locator(".item").first().click();
    await page.getByRole("button", { name: "Archivar" }).click();
    await expect(page.locator("#archived .item", { hasText: out })).toContainText(friends!);
    await expect(page.locator("#categories")).not.toContainText(family!);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(group.locator(".inside li")).toHaveCount(2);
  });

  test("CARD-01 he adds a card and the app recognises it; archived, it does not", async ({ page }) => {
    // Given a card that he adds
    const name = unique("Plástico");
    await goTo(page, "Tarjetas");
    await page.getByRole("button", { name: "Agregar tarjeta" }).click();
    await nameIt(page, name);
    await expect(page.locator("#cards")).toContainText(name);
    // When he says it in an expense
    await page.getByRole("button", { name: "Cerrar" }).click();
    await say(page, `5 mil algo con tarjeta ${name}, amigos`);
    // Then it is paid with that one
    await expect(fact(page, "Forma de pago")).toContainText(name);
    // And when he archives it, it is not recognised
    await goTo(page, "Tarjetas");
    await page.locator("#cards .item", { hasText: name }).click();
    await page.getByRole("button", { name: "Archivar" }).click();
    await expect(page.locator("#archived")).toContainText(name);
    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect(fact(page, "Forma de pago")).not.toContainText(name);
  });

  test("LRN-04 he finds something learned and makes the app forget it", async ({ page }) => {
    // Given a word that the app learned
    const what = unique("zoquetes").replace(" ", "");
    await load(page, `5 mil ${what}, amigos`);
    await sent(today(page, what));
    // When he looks for it and makes the app forget both the detail and the word
    await goTo(page, "Lo que aprendió");
    await page.getByLabel("Buscar").fill(what);
    const found = page.locator("#learned .item", { hasText: what });
    await expect(found).toHaveCount(2);
    await expect(found.first()).toContainText("Va a Amigos");
    await found.first().getByRole("button", { name: "Olvidar" }).click();
    await expect(found).toHaveCount(1);
    await found.first().getByRole("button", { name: "Olvidar" }).click();
    await expect(found).toHaveCount(0);
    // Then the next time it asks
    await page.getByRole("button", { name: "Cerrar" }).click();
    await say(page, `6 mil ${what}`);
    await expect(fact(page, "Categoría")).toContainText("Elegí una");
  });

  test("DWN-01, DWN-02, DWN-03 he downloads everything and the sheet, and sees when it was", async ({ page }) => {
    // Given an expense
    const what = unique("Tetera");
    await load(page, `7 mil ${what}, amigos`);
    await sent(today(page, what));
    await page.getByRole("button", { name: "Más", exact: true }).click();
    // When he downloads everything, and then the sheet
    const [everything] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar todos mis datos" }).click()]);
    await expect(page.locator("#view")).toContainText("La última descarga completa fue hoy.");
    const [sheet] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar los gastos para Excel" }).click()]);
    // Then both files have it
    expect(everything.suggestedFilename()).toMatch(/^guita-\d{4}-\d\d-\d\d\.json$/);
    const { tables } = JSON.parse(await readFile(await everything.path(), "utf8"));
    expect(tables.expenses.map(({ detail }: { detail: string }) => detail)).toContain(what);
    expect(sheet.suggestedFilename()).toMatch(/^guita-gastos-.*\.csv$/);
    expect(await readFile(await sheet.path(), "utf8")).toContain(`;${what};Amigos;;7000,00;`);
  });

  test("DWN-03 after more than a week without a copy, Cargar reminds him", async ({ page }) => {
    // Given that the last full download was nine days ago
    let last = new Date(Date.now() - 9.5 * 24 * 60 * 60 * 1000).toISOString();
    await page.route("**/api/downloads", (route) => (route.request().method() === "GET" ? route.fulfill({ json: { last } }) : route.fallback()));
    await page.reload();
    // When he opens the app
    await expect(page.locator("#reminder")).toContainText("Hace 9 días que no descargás tus datos.");
    // Then he can do it right there, and the reminder goes
    last = new Date().toISOString();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar ahora" }).click()]);
    expect(download.suggestedFilename()).toContain("guita-");
    await expect(page.locator("#reminder")).toHaveCount(0);
  });

  test("PWA-10 the screens of Más fit 320 px, and everything that is touched measures 44 px", async ({ browser }) => {
    // Given a small phone
    const page = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
    await open(page);
    await page.getByRole("button", { name: "Más", exact: true }).click();
    // When he opens each screen
    for (const name of ["Categorías", "Tarjetas y reglas", "Gastos recurrentes", "Lo que aprendió", "Descartados"]) {
      await page.getByRole("button", { name }).click();
      await expect(page.locator("#title")).toHaveText(name);
      await expect(page.locator("#view .list")).not.toHaveCount(0);
      // Then nothing goes past the screen nor is too small
      const { wide, small } = await page.evaluate(() => ({
        wide: document.querySelector("#view")!.scrollWidth - document.querySelector("#view")!.clientWidth,
        small: [...document.querySelectorAll("button, input, select")].filter((one) => (one.closest("label.check") ?? one).getBoundingClientRect().height < 44).map((one) => one.textContent),
      }));
      expect({ name, wide, small }).toEqual({ name, wide: 0, small: [] });
      await page.getByRole("button", { name: "‹ Volver a Más" }).click();
    }
  });
});
