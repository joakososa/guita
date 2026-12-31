// Sub-categories and key words through the API (docs/specs/categories.md, ADR-0022). Given-When-Then. Names are invented.

import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

interface Category {
  id: string;
  name: string;
  color: string;
  role: string | null;
  parentId: string | null;
  keywords: string[];
  version: number;
  archivedAt: string | null;
}

let me: Person;
let outings: Category;
beforeEach(async () => {
  me = await newPerson();
  outings = await given({ name: "Salidas", color: "#d6409f" });
});

const PATH = "/api/categories";
const add = (data: object, who = me) => who.call("POST", PATH, { id: crypto.randomUUID(), ...data });
async function given(data: object, who = me): Promise<Category> {
  const res = await add(data, who);
  expect(res.status, res.text).toBe(201);
  return res.body;
}
const change = (one: Category, changes: object) => me.call("PATCH", `${PATH}/${one.id}`, { version: one.version, ...changes });
const list = async () => (await me.call("GET", PATH)).body as Category[];
const now = async (one: Category) => (await list()).find(({ id }) => id === one.id)!;

describe("Sub-categories", () => {
  it("CAT-07 one goes inside a category, with its colour, also when that colour changes", async () => {
    // Given a sub-category added without a colour
    const friends = await given({ name: "Amigos", parentId: outings.id });
    expect(friends).toMatchObject({ parentId: outings.id, color: "#d6409f" });
    // When the colour of its category changes
    await change(outings, { color: "#0f8b9c" });
    // Then hers is the new one, and it cannot have another
    expect(await now(friends)).toEqual({ ...friends, color: "#0f8b9c" });
    expect((await change(friends, { color: "#112233" })).status).toBe(400);
  });

  it("CAT-07 repeating the creation of one does not repeat it", async () => {
    // Given one that was sent, with a key word
    const body = { id: crypto.randomUUID(), name: "Citas", parentId: outings.id, keywords: ["Pepi"] };
    const first = await me.call("POST", PATH, body);
    // When it is sent again, the same or inside another one
    // Then the same is the one there is, and the other is a conflict
    expect(await me.call("POST", PATH, body)).toMatchObject({ status: 200, body: first.body });
    expect((await me.call("POST", PATH, { ...body, parentId: null, color: "#112233" })).status).toBe(409);
  });

  it("CAT-07 there is only one level", async () => {
    // Given a category with one inside, and another category
    const friends = await given({ name: "Amigos", parentId: outings.id });
    const home = await given({ name: "Casa", color: "#8d6e4f" });
    const [charges, debt] = (await list()).filter(({ role }) => role);
    const archived = await given({ name: "Vieja", color: "#112233" });
    await change(archived, { archived: true });
    const other = await given({ name: "Ajena", color: "#112233" }, await newPerson());
    // When something goes inside a sub-category, an archived one, one that always exists, somebody else's or none
    for (const parentId of [friends.id, archived.id, debt!.id, other.id, crypto.randomUUID(), "x"]) {
      expect((await add({ name: "Nueva", parentId })).status, parentId).toBe(400);
      expect((await change(home, { parentId })).status, parentId).toBe(400);
    }
    // Or a category with sub-categories, one that always exists, or itself, goes inside another
    expect((await change(outings, { parentId: home.id })).status).toBe(400);
    expect((await change(charges!, { parentId: home.id })).status).toBe(400);
    expect((await change(home, { parentId: home.id })).status).toBe(400);
    // Then nothing changed
    expect(await now(home)).toEqual(home);
    expect(await now(outings)).toEqual(outings);
  });

  it("CAT-07 a category can go inside another one, and come out", async () => {
    // Given two categories
    const friends = await given({ name: "Amigos", color: "#112233" });
    // When one goes inside the other
    const inside = (await change(friends, { parentId: outings.id })).body;
    expect(inside).toMatchObject({ parentId: outings.id, color: "#d6409f", version: 2 });
    // Then it can come out, with the colour it is given
    expect((await change(inside, { parentId: null, color: "#5aa9e6" })).body).toMatchObject({ parentId: null, color: "#5aa9e6" });
  });

  it("CAT-07 archiving a category archives its sub-categories, and bringing it back brings back those", async () => {
    // Given a category with two inside, one of them already archived
    const friends = await given({ name: "Amigos", parentId: outings.id });
    const old = await given({ name: "Vieja", parentId: outings.id });
    await change(old, { archived: true });
    const oldArchived = await now(old);
    // When he archives the category
    const archived = (await change(outings, { archived: true })).body;
    // Then the other one goes with it, and alone it cannot come back
    const gone = await now(friends);
    expect(gone).toMatchObject({ archivedAt: archived.archivedAt, version: 2 });
    expect((await change(gone, { archived: false })).status).toBe(400);
    // And when he brings it back, the one that was already archived stays so
    await change(archived, { archived: false });
    expect(await now(friends)).toMatchObject({ archivedAt: null, version: 3 });
    expect(await now(old)).toEqual(oldArchived);
  });

  it("CAT-05 a sub-category cannot have the name of any other one", async () => {
    // Given Salidas
    // When a sub-category is called the same
    const res = await add({ name: "SALIDAS", parentId: outings.id });
    // Then it is refused, saying which one has it
    expect(res).toMatchObject({ status: 409, body: { current: { id: outings.id } } });
  });

  it("DWN-02 the sheet says the category and the sub-category", async () => {
    // Given an expense in a sub-category and another one straight in the category
    const friends = await given({ name: "Amigos", parentId: outings.id });
    for (const [detail, categoryId] of [["Pollo", friends.id], ["Cine", outings.id]])
      await me.call("POST", "/api/expenses", { phrase: detail, detail, amount: { cents: 100, currency: "ARS" }, categoryId, date: "2027-01-02", loadedAt: "2027-01-02T12:00:00.000Z" });
    // When he downloads the sheet
    const { text } = await me.call("GET", "/api/expenses.csv");
    // Then each one is in its columns
    expect(text).toContain("Fecha;Detalle;Categoría;Sub-categoría;Monto;");
    expect(text).toContain("2027-01-02;Pollo;Salidas;Amigos;1,00;");
    expect(text).toContain("2027-01-02;Cine;Salidas;;1,00;");
  });
});

describe("Key words", () => {
  it("CAT-09 he writes them as he likes, and changes them", async () => {
    // Given a sub-category with a key word, written with spaces and repeated
    const dates = await given({ name: "Citas", parentId: outings.id, keywords: [" Pepi ", "pepi", "Luna Park"] });
    expect(dates.keywords).toEqual(["Pepi", "Luna Park"]);
    // When he changes them
    const changed = (await change(dates, { keywords: ["Pepita"] })).body;
    // Then those are the ones, and changing the name leaves them
    expect(changed.keywords).toEqual(["Pepita"]);
    expect((await change(changed, { name: "Citas lindas" })).body.keywords).toEqual(["Pepita"]);
  });

  it("CAT-09 one that another category has is refused, and it says which", async () => {
    // Given a key word in Citas
    const dates = await given({ name: "Citas", parentId: outings.id, keywords: ["Pepi"] });
    const gifts = await given({ name: "Regalos", color: "#e0b100" });
    // When it goes in another one, written in another way
    for (const res of [await change(gifts, { keywords: ["PEPÍ"] }), await add({ name: "Otra", color: "#112233", keywords: ["pepi"] })]) {
      // Then it is refused
      expect(res).toMatchObject({ status: 409, body: { current: { id: dates.id } } });
    }
    expect((await now(gifts)).keywords).toEqual([]);
  });

  it.each([["not a list", "Pepi"], ["not a text", [7]], ["empty", ["Pepi", " "]], ["too long", ["x".repeat(41)]], ["too many", Array.from({ length: 31 }, (_, i) => `p${i}`)]])(
    "CAT-09 refuses key words that are %s",
    async (_, keywords) => {
      // Given a category
      // When wrong key words are sent
      // Then nothing changes
      expect((await change(outings, { keywords })).status).toBe(400);
      expect(await now(outings)).toEqual(outings);
    },
  );
});
