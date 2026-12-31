// The record of changes (docs/specs/audit.md). Given-When-Then. Every name and amount is invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

let me: Person;
beforeEach(async () => void (me = await newPerson()));

const records = async (id: string) =>
  (await env.DB.prepare("SELECT * FROM audit_log WHERE entity_id = ? ORDER BY id").bind(id).all<Record<string, string | null>>()).results;

const expense = () => ({ phrase: "5 mil taxi", detail: "Taxi", amount: { cents: 500_000, currency: "ARS" }, date: "2027-01-15", loadedAt: "2027-01-15T12:00:00.000Z" });

const LISTS: [string, string, () => object, object, object][] = [
  ["expenses", "/api/expenses", expense, { detail: "Taxi de vuelta" }, { amount: { cents: "x" } }],
  ["categories", "/api/categories", () => ({ name: "Plantas", color: "#2f6fde" }), { name: "Jardín" }, { name: " " }],
  ["cards", "/api/cards", () => ({ name: "Inventada" }), { name: "Otra inventada" }, { name: " " }],
];

describe.each(LISTS)("Record of changes: %s", (entity, path, data, changes, wrong) => {
  it("AUD-01 each write leaves one record: whose, who made it, what, before and after", async () => {
    // Given a new row
    const id = crypto.randomUUID();
    const created = (await me.call("POST", path, { id, ...data() })).body;
    // When it is changed
    const changed = (await me.call("PATCH", `${path}/${id}`, { version: 1, ...changes })).body;
    // Then there are two records, with how it was and how it is
    const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(me.email).first<string>("id");
    const rows = await records(id);
    expect(rows.map((row) => [row.operation, JSON.parse(row.before_json ?? "null"), JSON.parse(row.after_json!)])).toEqual([
      ["create", null, created],
      ["update", created, changed],
    ]);
    for (const row of rows) expect(row).toMatchObject({ user_id: user, actor: "pwa", entity });
    expect(rows[1]!.changed_at).toBe(changed.updatedAt);
  });

  it("AUD-02 what is refused or changes nothing leaves no record", async () => {
    // Given a row
    const id = crypto.randomUUID();
    const body = { id, ...data() };
    await me.call("POST", path, body);
    // When its creation is repeated or its id taken, and it is changed from an old version or with wrong data
    const answers = [
      await me.call("POST", path, body),
      await me.call("POST", path, { ...body, ...changes }),
      await me.call("PATCH", `${path}/${id}`, { version: 7, ...changes }),
      await me.call("PATCH", `${path}/${id}`, { version: 1, ...wrong }),
    ];
    // Then there is only the record of the creation
    // (an expense whose id is taken answers with the one that is there, whatever it says now)
    expect(answers.map(({ status }) => status)).toEqual([200, entity === "expenses" ? 200 : 409, 409, 400]);
    expect(await records(id)).toHaveLength(1);
  });

  it("AUD-03 if the record cannot be saved, neither is the write", async () => {
    // Given somebody already in the app, and a table of records that fails, only in this test
    await me.call("GET", path);
    await env.DB.prepare("ALTER TABLE audit_log RENAME TO audit_log_off").run();
    try {
      // When he adds a row
      const id = crypto.randomUUID();
      const res = await me.call("POST", path, { id, ...data() });
      // Then it was not saved
      expect(res.status).toBe(500);
      expect(await env.DB.prepare(`SELECT id FROM ${entity} WHERE id = ?`).bind(id).first()).toBeNull();
    } finally {
      await env.DB.prepare("ALTER TABLE audit_log_off RENAME TO audit_log").run();
    }
  });
});
