// What the browser tests share: opening the app and loading expenses. Every phrase and amount is invented.

import { randomUUID } from "node:crypto";
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

/** A word that no other test uses, so that they do not teach each other's expenses to the app. */
export const unique = (label: string) => `${label} ${Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 7)}`;

export async function open(page: Page) {
  await page.goto("/");
  await updated(page);
}
/** Each test is somebody new, with nothing loaded: his months are one after the other, so two tests cannot share them. */
export const asSomebodyNew = base.extend({
  extraHTTPHeaders: async ({}, use) => use({ "X-Test-Person": randomUUID() }),
});
/** Waits until the app has what the server says now. */
export const updated = (page: Page) => expect(page.locator("body")).toHaveAttribute("data-updated", /./);

export async function givenLists(request: APIRequestContext) {
  // 409: another test already added them.
  for (const [name, color] of [["Amigos", "#d6409f"], ["Súper", "#2f6fde"]])
    expect([201, 409]).toContain((await request.post("/api/categories", { data: { name, color } })).status());
  expect([201, 409]).toContain((await request.post("/api/cards", { data: { name: "Inventada" } })).status());
}

export const say = (page: Page, phrase: string) => page.getByRole("textbox", { name: "Gasto" }).fill(phrase);
export const fact = (page: Page, name: string) => page.locator(".fact", { hasText: name });
export const today = (page: Page, text: string) => page.locator("#today .item", { hasText: text });
export const toComplete = (page: Page, text: string) => page.locator("#to-complete .item", { hasText: text });
export const save = (page: Page) => page.getByRole("button", { name: /^Guardar/ }).click();
export const sent = (item: ReturnType<typeof today>) => expect(item).not.toContainText("sin enviar");
export const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

export async function load(page: Page, phrase: string) {
  await say(page, phrase);
  await save(page);
}
