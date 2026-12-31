// The official dollar to buy (docs/specs/dollars.md, ADR-0020). Given-When-Then, with a fixed clock and invented answers
// with the shape that ComparaDólar documents (https://comparadolar.ar/openapi.json).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { call } from "./helpers";

const quote = (slug: string, ask: unknown, changes: object = {}) => ({
  slug,
  name: slug,
  bid: 1000,
  ask,
  usdType: "Oficial",
  hours: { open: "10:00", close: "17:00" },
  lastSeenAt: new Date().toISOString(),
  stale: false,
  ...changes,
});
/** The service, answering that. */
const service = (body: unknown, status = 200) => vi.fn(async (_url: string) => Response.json(body, { status }));
const dollar = async (fetch?: (url: string) => Promise<Response>) => (await call("GET", "/api/dollar", { fetch })).body;

/** Argentina is three hours behind UTC. */
const at = (local: string) => vi.setSystemTime(new Date(`${local}:00-03:00`));

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM dollar_rates").run();
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-15T12:00");
});
afterEach(() => vi.useRealTimers());

describe("The dollar of the day", () => {
  it("USD-02 it uses the cheapest to buy, with its bank and its day", async () => {
    // Given the two banks, another cheaper one and another kind of dollar
    const quotes = [quote("bancor", 1520.5), quote("banco-ciudad", 1515), quote("banco-inventado", 1400), quote("bancor", 1300, { usdType: "MEP" })];
    // When the app asks for the dollar
    // Then it is the one of Ciudad
    expect(await dollar(service(quotes))).toEqual({ rate: { cents: 151_500, source: "ciudad", day: "2027-01-15" }, outdated: false });
  });

  it.each([
    ["is not in the answer", []],
    ["has an old price", [quote("banco-ciudad", 1100, { stale: true })]],
    ["has no price", [quote("banco-ciudad", null)]],
    ["has a price out of any range", [quote("banco-ciudad", 15)]],
    ["has a price in another format", [quote("banco-ciudad", "1.100,00")]],
    ["sells for less than it buys", [quote("banco-ciudad", 1100, { bid: 1500 })]],
  ])("USD-02 if one bank %s, it uses the other one", async (_, ciudad) => {
    // Given that only Bancor is useful
    // When the app asks for the dollar
    // Then it is the one of Bancor
    expect((await dollar(service([quote("bancor", 1520), ...ciudad]))).rate).toMatchObject({ cents: 152_000, source: "bancor" });
  });

  it("USD-02 it asks once a day", async () => {
    // Given that it already has today's
    const first = await dollar(service([quote("bancor", 1520)]));
    at("2027-01-15T23:50");
    // When the app opens again that day, and then the next one
    const sameDay = service([quote("bancor", 1600)]);
    expect(await dollar(sameDay)).toEqual(first);
    at("2027-01-16T10:30");
    const nextDay = service([quote("bancor", 1600)]);
    // Then only the next day it asks
    expect(await dollar(nextDay)).toMatchObject({ rate: { cents: 160_000, day: "2027-01-16" } });
    expect([sameDay.mock.calls.length, nextDay.mock.calls.length]).toEqual([0, 1]);
  });

  it("USD-02 before the bank opens it is still the rate of the previous day, and later it asks again", async () => {
    // Given that the app opens half an hour after midnight
    at("2027-01-15T00:30");
    expect(await dollar(service([quote("bancor", 1520)]))).toEqual({ rate: { cents: 152_000, source: "bancor", day: "2027-01-14" }, outdated: false });
    // When it opens again with the bank open
    at("2027-01-15T10:05");
    // Then it has the price of that day
    expect((await dollar(service([quote("bancor", 1530)]))).rate).toMatchObject({ cents: 153_000, day: "2027-01-15" });
  });
});

describe("Without today's rate", () => {
  it.each([
    ["does not answer", async () => Promise.reject(new Error("down"))],
    ["answers with an error", service({ error: true }, 503)],
    ["answers something else", service({ hello: "there" })],
    ["answers a page", async () => new Response("<html>")],
    ["answers a list of nonsense", service([null, 7, "bancor", { slug: "bancor" }])],
    ["does not have the two banks", service([quote("banco-inventado", 1400)])],
  ])("USD-03 if the service %s, it uses the last one and says so", async (_, broken) => {
    // Given the rate of the day before
    await dollar(service([quote("bancor", 1520)]));
    at("2027-01-16T12:00");
    // When today's cannot be obtained
    // Then it is the last one, with its day
    expect(await dollar(broken)).toEqual({ rate: { cents: 152_000, source: "bancor", day: "2027-01-15" }, outdated: true });
  });

  it("USD-03 if there was never one, it says so instead of making one up", async () => {
    // Given that nothing was ever saved
    // When it cannot be obtained
    // Then the app has to ask him
    expect(await dollar()).toEqual({ rate: null, outdated: true });
  });

  it("USD-03 a bank that stopped answering does not win with an old price", async () => {
    // Given the two banks, with Ciudad cheaper
    await dollar(service([quote("bancor", 1520), quote("banco-ciudad", 1500)]));
    // When the next day only Bancor answers, more expensive
    at("2027-01-16T12:00");
    // Then it is today's, not yesterday's
    expect((await dollar(service([quote("bancor", 1550)]))).rate).toMatchObject({ source: "bancor", cents: 155_000 });
  });

  it("ADR-0020 nothing of his is sent to the service", async () => {
    // Given the service
    const fetch = service([quote("bancor", 1520)]);
    // When the app asks for the dollar
    await dollar(fetch);
    // Then it only asks for the public list
    expect(fetch.mock.calls[0]![0]).toBe("https://api.comparadolar.ar/usd");
    expect((fetch.mock.calls[0] as unknown[])[1]).not.toHaveProperty("headers");
  });
});
