// His categories and his cards through the API (docs/specs/categories.md, docs/specs/cards.md, ADR-0019).
// Given-When-Then. Names are invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

interface Item {
  id: string;
  name: string;
  color?: string;
  role?: string | null;
  version: number;
  archivedAt: string | null;
}

let me: Person;
beforeEach(async () => {
  me = await newPerson();
});

const lists = [
  { path: "/api/categories", req: "CAT", data: { name: "Súper", color: "#2f6fde" } },
  { path: "/api/cards", req: "CARD-01", data: { name: "Tarjeta inventada" } },
] as const;

const list = async (path: string, who = me) => (await who.call("GET", path)).body as Item[];
async function givenOne(path: string, data: object, who = me): Promise<Item> {
  const res = await who.call("POST", path, { id: crypto.randomUUID(), ...data });
  expect(res.status).toBe(201);
  return res.body;
}

describe("Who the data belongs to", () => {
  it("ADR-0019 the first request creates his user, and only one", async () => {
    // Given somebody who never got in
    // When several requests arrive at once, as when the app opens
    await Promise.all([1, 2, 3, 4].map(() => me.call("GET", "/api/categories")));
    // Then there is one user with that email
    const users = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(me.email).all();
    expect(users.results).toHaveLength(1);
  });

  it.each(lists)("ADR-0019 nobody sees or changes what belongs to somebody else: $path", async ({ path, data }) => {
    // Given something of another person
    const other = await newPerson();
    const theirs = await givenOne(path, data, other);
    // When I list mine, or try to change or reuse theirs
    const mine = await list(path);
    const change = await me.call("PATCH", `${path}/${theirs.id}`, { version: 1, name: "Cambiada" });
    const reuse = await me.call("POST", path, { id: theirs.id, ...data });
    // Then I do not see it, and theirs stays the same
    expect(mine.map((item) => item.id)).not.toContain(theirs.id);
    expect(change.status).toBe(404);
    expect(reuse.status).toBe(400);
    expect(await list(path, other)).toContainEqual(theirs);
  });

  it("ADR-0019 the owner sent by the client is ignored, and each change is recorded with its real owner", async () => {
    // Given another person
    const other = await newPerson();
    await other.call("GET", "/api/cards");
    const users = await env.DB.prepare("SELECT id, email FROM users WHERE email IN (?, ?)").bind(me.email, other.email).all<{ id: string; email: string }>();
    // When I send something with their id as the owner
    const card = await givenOne("/api/cards", { name: "Mía", user_id: users.results[0]!.id, userId: users.results[0]!.id });
    // Then it is mine, in the table and in the record of changes
    const owner = await env.DB.prepare("SELECT u.email FROM cards c JOIN users u ON u.id = c.user_id WHERE c.id = ?").bind(card.id).first("email");
    const recorded = await env.DB.prepare("SELECT u.email FROM audit_log a JOIN users u ON u.id = a.user_id WHERE a.entity = 'cards' AND a.entity_id = ?").bind(card.id).first("email");
    expect([owner, recorded]).toEqual([me.email, me.email]);
  });
});

describe.each(lists)("What categories and cards share: $path", ({ path, req, data }) => {
  it(`${req} he adds one, and sending it again does not repeat it`, async () => {
    // Given one added from the phone
    const body = { id: crypto.randomUUID(), ...data };
    const first = await me.call("POST", path, body);
    // When the same request is sent again because the answer was lost
    const again = await me.call("POST", path, body);
    // Then it is there once
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body).toEqual(first.body);
    expect((await list(path)).filter((item) => item.id === body.id)).toHaveLength(1);
  });

  it(`${req} he changes its name`, async () => {
    // Given one
    const one = await givenOne(path, data);
    // When he changes its name
    const res = await me.call("PATCH", `${path}/${one.id}`, { version: 1, name: "  Otro nombre " });
    // Then the list has the new one, without the spaces around it, and the rest as it was
    expect(res.status).toBe(200);
    expect(await list(path)).toContainEqual({ ...one, name: "Otro nombre", version: 2, updatedAt: res.body.updatedAt });
  });

  it(`${req} he archives it and can bring it back`, async () => {
    // Given one
    const one = await givenOne(path, data);
    // When he archives it
    const archived = await me.call("PATCH", `${path}/${one.id}`, { version: 1, archived: true });
    // Then it is still in the list, marked, because its expenses keep it
    expect(archived.body.archivedAt).not.toBeNull();
    expect((await list(path)).find((item) => item.id === one.id)?.archivedAt).toBe(archived.body.archivedAt);
    // And it can be brought back
    const back = await me.call("PATCH", `${path}/${one.id}`, { version: 2, archived: false });
    expect(back.body.archivedAt).toBeNull();
  });

  it("CAT-05 the name of another one is refused, even with other capitals or accents, and it says which", async () => {
    // Given one, archived, and a different one
    const one = await givenOne(path, { ...data, name: "Café y té" });
    await me.call("PATCH", `${path}/${one.id}`, { version: 1, archived: true });
    const two = await givenOne(path, data);
    // When its name is used for a new one, or to rename the other
    const added = await me.call("POST", path, { ...data, name: "CAFE Y TE" });
    const renamed = await me.call("PATCH", `${path}/${two.id}`, { version: 1, name: "cafe y té." });
    // Then both are refused, with the one that has it
    for (const res of [added, renamed]) {
      expect(res.status).toBe(409);
      expect(res.body.current).toMatchObject({ id: one.id, name: "Café y té" });
    }
    expect((await list(path)).find((item) => item.id === two.id)?.name).toBe(data.name);
  });

  it("CAT-05 its own name can be written in another way", async () => {
    // Given one
    const one = await givenOne(path, { ...data, name: "cafe" });
    // When he corrects its accent
    // Then it is not taken as repeated
    expect((await me.call("PATCH", `${path}/${one.id}`, { version: 1, name: "Café" })).status).toBe(200);
  });

  it("ADR-0005 a change based on an old version is refused, and it says how it is now", async () => {
    // Given one that changed somewhere else
    const one = await givenOne(path, data);
    await me.call("PATCH", `${path}/${one.id}`, { version: 1, name: "La nueva" });
    // When a change based on the first version arrives
    const res = await me.call("PATCH", `${path}/${one.id}`, { version: 1, name: "La vieja" });
    // Then nothing changes
    expect(res.status).toBe(409);
    expect(res.body.current).toMatchObject({ id: one.id, name: "La nueva", version: 2 });
  });

  it.each([
    ["no name", { name: undefined }],
    ["an empty name", { name: "  " }],
    ["a name with no letters or numbers", { name: "!!" }],
    ["a name that is too long", { name: "x".repeat(41) }],
    ["a name that is not a text", { name: 7 }],
    ["an id that is not a UUID", { id: "1" }],
  ])("refuses %s", async (_, wrong) => {
    // Given data that cannot be saved
    const before = await list(path);
    // When it is sent
    const res = await me.call("POST", path, { ...data, ...wrong });
    // Then it is refused and nothing is saved
    expect(res.status).toBe(400);
    expect(await list(path)).toEqual(before);
  });

  it.each([
    ["no version", { name: "Otra" }],
    ["nothing to change", { version: 1 }],
    ["an empty name", { version: 1, name: " " }],
    ["archived that is not yes or no", { version: 1, archived: "sí" }],
  ])("refuses a change with %s", async (_, wrong) => {
    // Given one
    const one = await givenOne(path, data);
    // When a wrong change is sent
    const res = await me.call("PATCH", `${path}/${one.id}`, wrong);
    // Then it is refused and it stays as it was
    expect(res.status).toBe(400);
    expect(await list(path)).toContainEqual(one);
  });
});

describe("Only of categories", () => {
  it("CAT-06 Deuda and Cargos de tarjeta exist from the first time", async () => {
    // Given somebody who never got in
    // When the categories are listed
    // Then the two are there, and nothing else
    expect((await list("/api/categories")).map(({ name, role }) => [name, role])).toEqual([
      ["Cargos de tarjeta", "card_charges"],
      ["Deuda", "debt"],
    ]);
  });

  it("CAT-06 they cannot be archived, and nobody can add another one with their role", async () => {
    // Given the two
    const fixed = await list("/api/categories");
    // When he archives them
    for (const { id, version } of fixed) {
      expect((await me.call("PATCH", `/api/categories/${id}`, { version, archived: true })).status).toBe(400);
    }
    // Then they stay, and a role sent by the client does nothing
    expect(await list("/api/categories")).toEqual(fixed);
    expect(await givenOne("/api/categories", { name: "Otra", color: "#112233", role: "debt" })).toMatchObject({ role: null });
  });

  it("CAT-03 he changes its colour, and a colour that is not one is refused", async () => {
    // Given a category
    const { id } = await givenOne("/api/categories", { name: "Súper", color: "#2F6FDE" });
    // When he changes its colour
    const res = await me.call("PATCH", `/api/categories/${id}`, { version: 1, color: "#AABBCC" });
    // Then it is saved, and the name stays
    expect(res.body).toMatchObject({ name: "Súper", color: "#aabbcc" });
    expect((await me.call("PATCH", `/api/categories/${id}`, { version: 2, color: "red" })).status).toBe(400);
  });
});
