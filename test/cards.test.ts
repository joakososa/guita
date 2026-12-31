// The dates of his cards and whose they are, through the API (docs/specs/credit.md, ADR-0024). Given-When-Then.
// Names are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

const JANUARY = { from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: 28 };
let me: Person;
let card: { id: string; version: number };

const change = (data: object, version = 1, who = me) => who.call("PATCH", `/api/cards/${card.id}`, { version, ...data });
const now = async () => (await me.call("GET", "/api/cards")).body[0];

beforeEach(async () => {
  me = await newPerson();
  card = (await me.call("POST", "/api/cards", { name: "Azul" })).body;
});

describe("The dates of a card", () => {
  it("CRED-11 a card starts without dates, and he sets them later", async () => {
    // Given a card he has just added. When he sets its dates. Then it has them
    expect(card).toMatchObject({ owner: null, dates: [] });
    expect(await change({ dates: JANUARY })).toMatchObject({ status: 200, body: { name: "Azul", version: 2, dates: [JANUARY] } });
    expect((await now()).dates).toEqual([JANUARY]);
  });

  it("CRED-02 changing them from a month on keeps the previous ones", async () => {
    // Given the dates from January
    await change({ dates: JANUARY });
    // When they change from March on, and then he corrects that same change
    const march = { from: "2027-03", closingDay: 20, dueDay: 1, dollarsDay: null };
    await change({ dates: march }, 2);
    expect((await now()).dates).toEqual([JANUARY, march]);
    await change({ dates: { ...march, closingDay: 21 } }, 3);
    // Then January is as it was, and there is still one from March
    expect((await now()).dates).toEqual([JANUARY, { ...march, closingDay: 21 }]);
    // And a change before the last one is refused: it would not hold
    expect((await change({ dates: { ...JANUARY, from: "2027-02" } }, 4)).status).toBe(400);
  });

  it("CRED-04 the day of the dollars is optional", async () => {
    const { dollarsDay: _, ...without } = JANUARY;
    expect((await change({ dates: without })).body.dates).toEqual([{ ...JANUARY, dollarsDay: null }]);
  });

  it("CRED-02 a new card can be added with its dates, and sending it again does not repeat it", async () => {
    const body = { id: crypto.randomUUID(), name: "Verde", owner: "Ana", dates: JANUARY };
    const [first, again] = [await me.call("POST", "/api/cards", body), await me.call("POST", "/api/cards", body)];
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(first.body).toMatchObject({ owner: "Ana", dates: [JANUARY] });
    expect(again.body).toEqual(first.body);
  });

  it("ADR-0005 dates based on an old version are refused, and nothing is saved", async () => {
    // Given that its name changed somewhere else
    await change({ name: "Azul 2" });
    // When dates based on the first version arrive. Then they are refused
    expect(await change({ dates: JANUARY })).toMatchObject({ status: 409, body: { current: { name: "Azul 2", dates: [] } } });
    expect((await now()).dates).toEqual([]);
  });

  it("CARD-01 the rest of its changes keep the dates", async () => {
    await change({ dates: JANUARY, owner: "Ana" });
    expect((await change({ name: "Otra" }, 2)).body).toMatchObject({ name: "Otra", owner: "Ana", dates: [JANUARY] });
    expect((await change({ archived: true }, 3)).body).toMatchObject({ owner: "Ana", dates: [JANUARY] });
  });

  it("ADR-0006 the record of changes says how they were and how they are", async () => {
    await change({ dates: JANUARY });
    const row = await env.DB.prepare("SELECT before_json, after_json FROM audit_log WHERE entity_id = ? AND operation = 'update'").bind(card.id).first<{ before_json: string; after_json: string }>();
    expect([JSON.parse(row!.before_json).dates, JSON.parse(row!.after_json).dates]).toEqual([[], [JANUARY]]);
  });

  it.each([
    ["a day that does not exist", { closingDay: 32 }],
    ["a day that is not whole", { dueDay: 5.5 }],
    ["no due day", { dueDay: undefined }],
    ["a month that does not exist", { from: "2027-13" }],
    ["dollars after the due day", { dollarsDay: 10 }],
    ["dollars before it closes", { dollarsDay: 20 }],
  ])("CRED-02 refuses %s", async (_, wrong) => {
    expect((await change({ dates: { ...JANUARY, ...wrong } })).status).toBe(400);
    expect((await now()).dates).toEqual([]);
  });

  it("ADR-0019 nobody sets the dates of somebody else's card", async () => {
    expect((await change({ dates: JANUARY }, 1, await newPerson())).status).toBe(404);
    expect((await now()).dates).toEqual([]);
  });
});

describe("Whose it is", () => {
  it("CRED-12 he says whose card it is, and can take it back", async () => {
    expect((await change({ owner: "  Ana " })).body.owner).toBe("Ana");
    expect((await change({ owner: null }, 2)).body.owner).toBeNull();
  });

  it.each([5, "", "x".repeat(41)])("CRED-12 refuses %j as a person", async (owner) => {
    expect((await change({ owner })).status).toBe(400);
  });
});
