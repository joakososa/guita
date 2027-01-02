// The people he shares expenses with, and the part of an expense that is with each one, through the API (docs/specs/debts.md,
// docs/specs/split.md, ADR-0025). Given-When-Then. Names and amounts are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

const pesos = (amount: number) => amount * 100;
let me: Person;
let out: string;

beforeEach(async () => {
  me = await newPerson();
  out = (await me.call("POST", "/api/categories", { name: "Salidas", color: "#2f6fde" })).body.id;
});

const people = async (who = me) => (await who.call("GET", "/api/people")).body as { id: string; name: string; version: number }[];
const names = async (who = me) => (await people(who)).map(({ name }) => name);
const dinner = (shares: object[] | undefined, more: object = {}) => ({
  ...{ phrase: "60 mil cena", detail: "Cena", amount: { cents: pesos(60_000), currency: "ARS" }, categoryId: out, date: "2027-01-15", loadedAt: "2027-01-15T23:00:00.000Z" },
  ...(shares && { shares }),
  ...more,
});
const add = (data: object, who = me) => who.call("POST", "/api/expenses", data);
const change = (id: string, version: number, data: object) => me.call("PATCH", `/api/expenses/${id}`, { version, ...data });

describe("The part of an expense that is with somebody", () => {
  it("EXP-05, DEBT-01 naming somebody is enough to add them", async () => {
    // Given nobody. When he splits a dinner with Juan and Caro
    const res = await add(dinner([{ person: "Juan", cents: pesos(20_000) }, { person: "Caro", cents: pesos(15_000) }]));
    // Then the expense keeps each part, in the order he said, and both are in his list
    const [caro, juan] = await people();
    expect(res).toMatchObject({
      status: 201,
      body: {
        amount: { cents: pesos(60_000) },
        shares: [
          { personId: juan!.id, cents: pesos(20_000), settles: false, debtId: null },
          { personId: caro!.id, cents: pesos(15_000), settles: false, debtId: null },
        ],
      },
    });
    expect([caro!.name, juan!.name]).toEqual(["Caro", "Juan"]);
  });

  it("DEBT-01 the same person written in another way is the same one", async () => {
    // Given Nico with an accent and a capital letter. When he names them without it, or by their id
    await add(dinner([{ person: "Nicolás", cents: 1 }]));
    const [nico] = await people();
    const again = await add(dinner([{ person: " nicolas ", cents: 1 }]));
    const byId = await add(dinner([{ personId: nico!.id, cents: 1 }]));
    // Then it is always the same person
    expect([again.body.shares[0].personId, byId.body.shares[0].personId]).toEqual([nico!.id, nico!.id]);
    expect(await names()).toEqual(["Nicolás"]);
  });

  it("DEBT-02 what somebody gives back is negative and pays what they owed", async () => {
    const back = dinner([{ person: "Juan", cents: pesos(-15_000), settles: true }], { amount: { cents: pesos(-15_000), currency: "ARS" } });
    expect((await add(back)).body.shares).toMatchObject([{ cents: pesos(-15_000), settles: true }]);
  });

  it("EXP-05 an expense without parts is all his, and he can add, change or take them out", async () => {
    // Given an expense of his
    const { id, shares } = (await add(dinner(undefined))).body;
    expect(shares).toEqual([]);
    // When he corrects it
    expect((await change(id, 1, { shares: [{ person: "Juan", cents: pesos(30_000) }] })).body.shares).toMatchObject([{ cents: pesos(30_000) }]);
    // Then another change leaves the parts as they were, and he can take them out
    expect((await change(id, 2, { detail: "Otra cena" })).body.shares).toHaveLength(1);
    expect((await change(id, 3, { shares: [] })).body.shares).toEqual([]);
    expect((await me.call("GET", "/api/expenses?month=2027-01")).body[0]).toMatchObject({ detail: "Otra cena", shares: [] });
  });

  it.each([
    ["more than the whole", [{ person: "Juan", cents: pesos(40_000) }, { person: "Caro", cents: pesos(30_000) }]],
    ["with the other sign", [{ person: "Juan", cents: pesos(-20_000) }]],
    ["zero", [{ person: "Juan", cents: 0 }]],
    ["a fraction of a cent", [{ person: "Juan", cents: 1.5 }]],
    ["the same person twice", [{ person: "Juan", cents: 1 }, { person: "juan", cents: 1 }]],
    ["nobody", [{ cents: 1 }]],
    ["a name that is not one", [{ person: " . ", cents: 1 }]],
    ["somebody who does not exist", [{ personId: crypto.randomUUID(), cents: 1 }]],
    ["a debt that does not exist", [{ person: "Juan", cents: 1, settles: true, debtId: crypto.randomUUID() }]],
    ["something that is not a list", "Juan"],
  ])("EXP-05 refuses %s, and adds nobody", async (_, shares) => {
    expect((await add(dinner(shares as object[]))).status).toBe(400);
    expect(await names()).toEqual([]);
  });

  it("EXP-05 the parts cannot be left above an amount he corrects, nor without an amount", async () => {
    const { id } = (await add(dinner([{ person: "Juan", cents: pesos(20_000) }]))).body;
    expect((await change(id, 1, { amount: { cents: pesos(10_000), currency: "ARS" } })).status).toBe(400);
    expect((await change(id, 1, { amount: null })).status).toBe(400);
    expect((await change(id, 1, { amount: { cents: pesos(20_000), currency: "ARS" } })).status).toBe(200);
  });
});

describe("His people", () => {
  it("CRED-12, DEBT-07 the owner of a card is one of them, and correcting the name corrects it everywhere", async () => {
    // Given a card of Ana, who is also in an expense
    const card = (await me.call("POST", "/api/cards", { name: "Verde", owner: "Ana" })).body;
    const { shares } = (await add(dinner([{ person: "ana", cents: 1 }]))).body;
    const [ana] = await people();
    expect([card.ownerId, shares[0].personId]).toEqual([ana!.id, ana!.id]);
    // When he corrects the name
    const res = await me.call("PATCH", `/api/people/${ana!.id}`, { version: 1, name: " Anita " });
    // Then the card says the new one
    expect(res).toMatchObject({ status: 200, body: { id: ana!.id, name: "Anita", version: 2 } });
    expect((await me.call("GET", "/api/cards")).body[0]).toMatchObject({ owner: "Anita", ownerId: ana!.id });
  });

  it("DEBT-01 two people cannot have the same name", async () => {
    await add(dinner([{ person: "Juan", cents: 1 }, { person: "Caro", cents: 1 }]));
    const [caro, juan] = await people();
    expect(await me.call("PATCH", `/api/people/${juan!.id}`, { version: 1, name: "caro" })).toMatchObject({ status: 409, body: { current: { id: caro!.id } } });
  });

  it("ADR-0005, ADR-0006 a change on an old version is refused, and each change is recorded", async () => {
    await add(dinner([{ person: "Juan", cents: 1 }]));
    const [juan] = await people();
    const rename = (version: number | undefined, name: unknown) => me.call("PATCH", `/api/people/${juan!.id}`, { version, name });
    await rename(1, "Juan P");
    expect(await rename(1, "Otro")).toMatchObject({ status: 409, body: { current: { name: "Juan P", version: 2 } } });
    expect([(await rename(2, "")).status, (await rename(undefined, "Juan")).status]).toEqual([400, 400]);
    const { results } = await env.DB.prepare("SELECT operation FROM audit_log WHERE entity = 'people' AND entity_id = ? ORDER BY rowid").bind(juan!.id).all();
    expect(results.map(({ operation }) => operation)).toEqual(["create", "update"]);
  });

  it("USER-01, ADR-0019 nobody sees or uses the people of somebody else", async () => {
    await add(dinner([{ person: "Juan", cents: 1 }]));
    const [juan] = await people();
    const other = await newPerson();
    expect(await names(other)).toEqual([]);
    expect((await other.call("PATCH", `/api/people/${juan!.id}`, { version: 1, name: "Mío" })).status).toBe(404);
    expect((await add({ ...dinner([{ personId: juan!.id, cents: 1 }]), categoryId: null }, other)).status).toBe(400);
  });
});
