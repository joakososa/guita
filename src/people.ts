// The people he lends to, owes or splits expenses with (docs/specs/debts.md, ADR-0025). Naming one adds them.

import { normalize } from "../web/rules/learned.js";
import { auditIfChanged } from "./core/audit";
import { conflict, invalid, notFound, type Result } from "./result";
import type { Session } from "./users";

const NAME_MAX = 40;
export const PERSON_RULE = `a person must have a name of up to ${NAME_MAX} characters, with some letter or number`;

export interface Person {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

const SELECT = "SELECT id, name, created_at AS createdAt, updated_at AS updatedAt, version FROM people";

export async function listPeople({ db, userId }: Session): Promise<Person[]> {
  return (await db.prepare(`${SELECT} WHERE user_id = ? ORDER BY name_key`).bind(userId).all<Person>()).results;
}

export function personName(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length <= NAME_MAX && normalize(name) ? name : null;
}

/** The one with that name, however it is written. If there is none, they are added. */
export async function personNamed(session: Session, name: string): Promise<Person> {
  const { db, userId, actor } = session;
  const key = normalize(name);
  const find = () => db.prepare(`${SELECT} WHERE user_id = ? AND name_key = ?`).bind(userId, key).first<Person>();
  const existing = await find();
  if (existing) return existing;

  const now = new Date().toISOString();
  const person: Person = { id: crypto.randomUUID(), name, createdAt: now, updatedAt: now, version: 1 };
  const [insert] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO people (id, user_id, name, name_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(person.id, userId, name, key, now, now),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: "people", entityId: person.id, before: null, after: person }),
  ]);
  // Another request may have added them in between.
  return insert?.meta.changes === 1 ? person : (await find())!;
}

/** Corrects the name, everywhere at once. */
export async function renamePerson(session: Session, id: string, input: Record<string, unknown>): Promise<Result<Person>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  const name = personName(input.name);
  if (!name) return invalid(PERSON_RULE);
  const find = (column: "id" | "name_key", value: string) => db.prepare(`${SELECT} WHERE user_id = ? AND ${column} = ?`).bind(userId, value).first<Person>();
  const before = await find("id", id);
  if (!before) return notFound;
  if (before.version !== input.version) return conflict(before);

  const now = new Date().toISOString();
  const after: Person = { ...before, name, updatedAt: now, version: before.version + 1 };
  const [update] = await db.batch([
    // OR IGNORE: if another one has that name, the unique index leaves this one as it was.
    db
      .prepare("UPDATE OR IGNORE people SET name = ?, name_key = ?, updated_at = ?, version = version + 1 WHERE id = ? AND user_id = ? AND version = ?")
      .bind(name, normalize(name), now, id, userId, before.version),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "update", entity: "people", entityId: id, before, after }),
  ]);
  if (update?.meta.changes === 1) return { ok: true, value: after };
  const taken = await find("name_key", normalize(name));
  const current = taken ?? (await find("id", id));
  return current ? conflict(current) : notFound;
}
