// What repeats every month and the instalments from before Guita, through the API (docs/specs/credit.md, ADR-0024).
// Given-When-Then. Names and amounts are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

const pesos = (amount: number) => amount * 100;
let me: Person;
let home: string;
let card: string;

beforeEach(async () => {
  me = await newPerson();
  home = (await me.call("POST", "/api/categories", { name: "Casa", color: "#2f6fde" })).body.id;
  card = (await me.call("POST", "/api/cards", { name: "Azul" })).body.id;
});

const rent = () => ({ detail: "Alquiler", categoryId: home, payment: { method: "account" }, currency: "ARS", day: 10, fromMonth: "2027-01", cents: pesos(300_000) });
const music = () => ({ detail: "Música", categoryId: home, payment: { method: "card", cardId: card }, currency: "USD", fromMonth: "2027-01", cents: 1_000 });
const add = (data: object, who = me) => who.call("POST", "/api/recurring", data);
const change = (id: string, version: number, data: object, who = me) => who.call("PATCH", `/api/recurring/${id}`, { version, ...data });
const list = async (who = me) => (await who.call("GET", "/api/recurring")).body;

describe("What repeats every month", () => {
  it("CRED-03, CRED-16 he adds one from the account and one on a card", async () => {
    // Given nothing. When he adds a rent and a subscription in dollars. Then they are in the list, without an end
    expect(await add(rent())).toMatchObject({
      status: 201,
      body: { detail: "Alquiler", payment: { method: "account" }, day: 10, untilMonth: null, amounts: [{ from: "2027-01", cents: pesos(300_000) }], version: 1 },
    });
    expect((await add(music())).body).toMatchObject({ payment: { method: "card", cardId: card }, currency: "USD", day: null });
    expect((await list()).map(({ detail }: { detail: string }) => detail)).toEqual(["Alquiler", "Música"]);
  });

  it("CRED-03 a new amount holds from its month on, and the previous months keep theirs", async () => {
    // Given a rent
    const { id } = (await add(rent())).body;
    // When it goes up in April, and he corrects that amount
    await change(id, 1, { amount: { from: "2027-04", cents: pesos(340_000) } });
    const res = await change(id, 2, { amount: { from: "2027-04", cents: pesos(350_000) } });
    // Then there are two amounts
    const amounts = [{ from: "2027-01", cents: pesos(300_000) }, { from: "2027-04", cents: pesos(350_000) }];
    expect(res).toMatchObject({ status: 200, body: { version: 3, amounts } });
    expect((await list())[0].amounts).toEqual(amounts);
    // And one before the last change is refused
    expect((await change(id, 3, { amount: { from: "2027-02", cents: 5 } })).status).toBe(400);
  });

  it("CRED-03 he stops it, and can bring it back", async () => {
    // Given one. When he stops it after March. Then it says so, and keeps the rest
    const { id } = (await add(rent())).body;
    expect((await change(id, 1, { untilMonth: "2027-03" })).body).toMatchObject({ untilMonth: "2027-03", detail: "Alquiler", day: 10 });
    expect((await change(id, 2, { untilMonth: null })).body.untilMonth).toBeNull();
  });

  it("CRED-03 he changes its name, its category or its day, and the day is optional", async () => {
    const { id } = (await add(rent())).body;
    const other = (await me.call("POST", "/api/categories", { name: "Otra", color: "#112233" })).body.id;
    expect((await change(id, 1, { detail: " Alquiler nuevo ", categoryId: other, day: null })).body).toMatchObject({ detail: "Alquiler nuevo", categoryId: other, day: null });
  });

  it("ADR-0007 sending it again does not repeat it, and the same id with other data is refused", async () => {
    const id = crypto.randomUUID();
    const [first, again] = [await add({ id, ...rent() }), await add({ id, ...rent() })];
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body).toEqual(first.body);
    expect((await add({ id, ...rent(), detail: "Otra cosa" })).status).toBe(409);
    expect(await list()).toHaveLength(1);
  });

  it("ADR-0005 a change based on an old version is refused, and not even its amount is saved", async () => {
    const { id } = (await add(rent())).body;
    await change(id, 1, { day: 12 });
    const res = await change(id, 1, { amount: { from: "2027-02", cents: 5 } });
    expect(res).toMatchObject({ status: 409, body: { current: { day: 12, version: 2 } } });
    expect((await list())[0].amounts).toHaveLength(1);
  });

  it("ADR-0006 every change is recorded", async () => {
    const { id } = (await add(rent())).body;
    await change(id, 1, { untilMonth: "2027-03" });
    const { results } = await env.DB.prepare("SELECT operation, after_json FROM audit_log WHERE entity = 'recurring' AND entity_id = ? ORDER BY id").bind(id).all<{ operation: string; after_json: string }>();
    expect(results.map(({ operation, after_json }) => [operation, JSON.parse(after_json).untilMonth])).toEqual([["create", null], ["update", "2027-03"]]);
  });

  it.each([
    ["no detail", { detail: " " }],
    ["no category", { categoryId: null }],
    ["a category that is not his", { categoryId: crypto.randomUUID() }],
    ["a card that is not his", { payment: { method: "card", cardId: crypto.randomUUID() }, day: null }],
    ["a card he does not name", { payment: { method: "card" }, day: null }],
    ["an amount of 0", { cents: 0 }],
    ["a currency that is not one", { currency: "EUR" }],
    ["a day that does not exist", { day: 32 }],
    ["a month that does not exist", { fromMonth: "2027-13" }],
  ])("CRED-03 refuses %s", async (_, wrong) => {
    expect((await add({ ...rent(), ...wrong })).status).toBe(400);
    expect(await list()).toEqual([]);
  });

  it("CRED-04 one on a card has no day of its own: it is due with the statement", async () => {
    expect((await add({ ...music(), day: 10 })).status).toBe(400);
    const { id } = (await add(music())).body;
    expect((await change(id, 1, { day: 10 })).status).toBe(400);
  });

  it.each([{}, { payment: { method: "cash" } }, { amount: { from: "2027-02" } }, { untilMonth: "marzo" }])("CRED-03 refuses the change %j", async (wrong) => {
    const { id } = (await add(rent())).body;
    expect((await change(id, 1, wrong)).status).toBe(400);
  });

  it("ADR-0019 nobody sees or changes what repeats for somebody else", async () => {
    const { id } = (await add(rent())).body;
    const other = await newPerson();
    expect(await list(other)).toEqual([]);
    expect((await change(id, 1, { day: 1 }, other)).status).toBe(404);
  });
});

describe("Instalments from before Guita", () => {
  const fridge = () => ({ phrase: "", detail: "Heladera", categoryId: home, amount: { cents: pesos(200_000), currency: "ARS" }, payment: { method: "card", cardId: card }, installments: 4, date: "2027-01-02", loadedAt: "2027-01-02T12:00:00.000Z" });

  it("CRED-14 it keeps the first statement he said, and he can correct it", async () => {
    // Given a fridge with 4 instalments left, from the statement that closes in January
    const { body } = await me.call("POST", "/api/expenses", { ...fridge(), fromMonth: "2027-01" });
    expect(body).toMatchObject({ installments: 4, fromMonth: "2027-01" });
    // When he corrects it. Then it changes; and in any other expense it is empty
    expect((await me.call("PATCH", `/api/expenses/${body.id}`, { version: 1, fromMonth: "2027-02" })).body.fromMonth).toBe("2027-02");
    expect((await me.call("POST", "/api/expenses", fridge())).body.fromMonth).toBeNull();
  });

  it("CRED-14 without a card it has none, and a month that does not exist is refused", async () => {
    expect((await me.call("POST", "/api/expenses", { ...fridge(), payment: { method: "cash" }, fromMonth: "2027-01" })).body.fromMonth).toBeNull();
    expect((await me.call("POST", "/api/expenses", { ...fridge(), fromMonth: "enero" })).status).toBe(400);
  });

  it("CRED-14 it is not an expense of the day he loads it", async () => {
    // Given the fridge, loaded today. When he looks at the month. Then that day has nothing
    await me.call("POST", "/api/expenses", { ...fridge(), fromMonth: "2027-01" });
    expect((await me.call("GET", "/api/months/2027-01")).body).toMatchObject({ count: 0, days: [] });
  });
});
