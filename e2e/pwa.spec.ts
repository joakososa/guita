// Spec: docs/specs/pwa.md (PWA-*). Runs against the TEST-ONLY server (e2e/worker.ts).

import { expect, test, type Page } from "@playwright/test";
import { comeBack, givenLists, load, open, say, sent, today, unique, updated } from "./screen";

test.beforeEach(({ request }) => givenLists(request));

const now = () => new Date();
const argentinaToday = () => now().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });

test("PWA-01 has what Chrome needs to offer installing it", async ({ page, request }) => {
  await open(page);
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(manifestHref!)).json();
  expect(manifest).toMatchObject({ name: "Guita", display: "standalone", start_url: "/" });
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  // The tab and the home screen show the same drawing: every icon exists and is what it says it is.
  const inPage = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(inPage).toContain("/icons/favicon.svg");
  for (const src of [...inPage, ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
    expect((await request.get(src)).headers()["content-type"], src).toContain(src.endsWith(".svg") ? "image/svg+xml" : "image/png");
  }
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()))).toBe(true);
});

test("PWA-01 asks for the manifest with the session, so that Access lets the icons through", async ({ page }) => {
  // Given the app behind Access, which answers any request without its cookie with the login page
  // When the browser opens the app
  await open(page);
  // Then the manifest is asked for with cookies, which browsers leave out of it by default
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("crossorigin", "use-credentials");
});

test("PWA-02 shows what it last knew at once, then refreshes", async ({ page }) => {
  const what = unique("Guardado");
  await open(page);
  await load(page, `14 mil ${what}, amigos`);
  await sent(today(page, what));

  // Hold the server back: the saved copy must show before it answers.
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/**", async (route) => {
    await gate;
    await route.continue();
  });
  await page.reload();
  await expect(today(page, what)).toBeVisible();
  release();
  await updated(page);
});

test("PWA-03 refreshes when the app comes back to the front", async ({ page, request }) => {
  await open(page);
  const what = unique("Desde otro lado");
  const { id } = (await (await request.get("/api/categories")).json()).find((one: { name: string }) => one.name === "Amigos");
  const data = { phrase: what, detail: what, amount: { cents: 100_000, currency: "ARS" }, categoryId: id, date: argentinaToday(), loadedAt: now().toISOString() };
  expect((await request.post("/api/expenses", { data })).status()).toBe(201);
  await expect(today(page, what)).toHaveCount(0);
  await comeBack(page);
  await expect(today(page, what)).toBeVisible();
});

test("PWA-04 shows a new expense at once, marked until the server confirms", async ({ page }) => {
  await open(page);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/expenses", async (route) => {
    if (route.request().method() === "POST") await gate;
    await route.continue();
  });
  const what = unique("Nuevo");
  await load(page, `14 mil ${what}, amigos`);
  await expect(today(page, what)).toContainText("sin enviar");
  release();
  await sent(today(page, what));
});

test("PWA-05, LOAD-07 keeps expenses loaded offline and sends them when back online", async ({ page, context, request }) => {
  await open(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const what = unique("Sin conexión");

  await context.setOffline(true);
  await load(page, `14 mil ${what}, amigos`);
  await expect(today(page, what)).toContainText("sin enviar");
  await expect(page.locator("#notice")).toContainText("Sin conexión");

  await page.reload(); // still offline: the service worker serves the app
  await expect(today(page, what)).toContainText("sin enviar");

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await sent(today(page, what));
  expect(await (await request.get("/api/expenses.csv")).text()).toContain(what);
});

test("PWA-06, MOV-04 refuses to overwrite an expense changed elsewhere and shows the current one", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const what = unique("Original");
  await open(a);
  await load(a, `14 mil ${what}, amigos`);
  await sent(today(a, what));
  await open(b);

  const rename = async (page: Page, text: string) => {
    await page.locator(".fact", { hasText: "Detalle" }).click();
    await page.getByLabel("Detalle", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Listo" }).click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
  };
  await today(b, what).click(); // B opens it first
  await today(a, what).click();
  await rename(a, `${what} (A)`);
  await expect(today(a, `${what} (A)`)).toBeVisible();

  await rename(b, `${what} (B)`);
  await expect(b.locator("#notice")).toContainText("cambió en otro lado");
  await expect(b.locator(".fact", { hasText: "Detalle" })).toContainText(`${what} (A)`);
});

test("PWA-07 discarding needs two taps, with no browser dialogs", async ({ page }) => {
  const what = unique("Repetida");
  let dialogs = 0;
  page.on("dialog", () => dialogs++);
  await open(page);
  await load(page, `14 mil ${what}, amigos`);
  await sent(today(page, what));
  await expect(today(page, what).getByText("Descartar")).toHaveCount(0);
  await today(page, what).click();
  await page.getByRole("button", { name: "Descartar este gasto" }).click();
  await expect(today(page, what)).toHaveCount(0);
  expect(dialogs).toBe(0);
});

test("PWA-08 an expired session offers to log in again", async ({ page }) => {
  await open(page);
  // What Access does when the session expired: redirect API calls to its login page.
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 302, headers: { Location: "https://e2e.cloudflareaccess.com/cdn-cgi/access/login" } }),
  );
  await comeBack(page);
  await expect(page.locator("#notice")).toContainText("Tu sesión venció");
  await expect(page.getByRole("button", { name: "Entrar de nuevo" })).toBeVisible();
});

test("PWA-09 the app's own copy has every file it uses and no API responses", async ({ page }) => {
  const used = new Set<string>();
  page.on("request", (request) => used.add(new URL(request.url()).pathname));
  await open(page);
  await load(page, `14 mil ${unique("Copia")}, amigos`);
  const cached = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) urls.push(new URL(req.url).pathname);
    }
    return urls;
  });
  expect(cached.filter((path) => path.startsWith("/api/"))).toEqual([]);
  expect(cached).toEqual(expect.arrayContaining([...used].filter((path) => /\.(js|css|woff2)$/.test(path) && path !== "/sw.js")));
});

for (const width of [320, 360]) {
  test(`PWA-10 is in Spanish, fits ${width} px and has a dark mode`, async ({ browser }) => {
    const pages: Page[] = [];
    for (const colorScheme of ["light", "dark"] as const) {
      const page = await (await browser.newContext({ viewport: { width, height: 740 }, colorScheme })).newPage();
      await open(page);
      await say(page, "1.234.567,89 algo con un nombre larguísimo que no entra en una línea en 12 cuotas con tarjeta inventada, amigos");
      expect(await page.evaluate(() => document.querySelector("#view")!.scrollWidth - document.querySelector("#view")!.clientWidth)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const small = await page.locator("#app button:visible").evaluateAll((buttons) => buttons.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent));
      expect(small).toEqual([]);
      pages.push(page);
    }
    expect(await pages[0]!.locator("html").getAttribute("lang")).toBe("es");
    const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await background(pages[1]!)).not.toBe(await background(pages[0]!));
  });
}
