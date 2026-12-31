// His categories and his cards (docs/specs/categories.md, docs/specs/cards.md): two lists of names that work the same,
// except that a category also has a colour and maybe a role.

import { normalize } from "../web/rules/learned.js";
import { auditIfChanged } from "./core/audit";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import type { Session } from "./users";

const NAME_MAX = 40;

export interface Card {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  archivedAt: string | null;
}

export interface Category extends Card {
  color: string;
  role: "debt" | "card_charges" | null;
}

interface Row {
  id: string;
  name: string;
  color?: string;
  role?: Category["role"];
  created_at: string;
  updated_at: string;
  version: number;
  archived_at: string | null;
}

type Input = Record<string, unknown>;

export const categories = listOf<Category>("categories", (row) => ({ ...cardFrom(row), color: row.color!, role: row.role ?? null }));
export const cards = listOf<Card>("cards", cardFrom);

function cardFrom(row: Row): Card {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    archivedAt: row.archived_at,
  };
}

function listOf<T extends Card & Partial<Category>>(table: "categories" | "cards", fromRow: (row: Row) => T) {
  const hasColor = table === "categories";

  async function find({ db, userId }: Session, column: "id" | "name_key", value: string): Promise<T | null> {
    const row = await db.prepare(`SELECT * FROM ${table} WHERE user_id = ? AND ${column} = ?`).bind(userId, value).first<Row>();
    return row ? fromRow(row) : null;
  }

  /** All of them, the archived ones too: their expenses keep them (CAT-04). */
  async function list({ db, userId }: Session): Promise<T[]> {
    const { results } = await db.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY name_key`).bind(userId).all<Row>();
    return results.map(fromRow);
  }

  async function create(session: Session, input: Input): Promise<Result<T>> {
    const { db, userId, actor } = session;
    const id = idFrom(input.id);
    if (!id) return invalid("id must be a UUID");
    const name = nameFrom(input.name);
    if (!name) return invalid(NAME_RULE);
    const color = hasColor ? colorFrom(input.color) : undefined;
    if (color === null) return invalid(COLOR_RULE);

    const now = new Date().toISOString();
    const row: Row = { id, name, color, role: null, created_at: now, updated_at: now, version: 1, archived_at: null };
    const columns = ["id", "user_id", "name", "name_key", ...(color ? ["color"] : []), "created_at", "updated_at"];
    const values = [id, userId, name, normalize(name), ...(color ? [color] : []), now, now];
    const [insert] = await db.batch([
      db.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...values),
      auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: table, entityId: id, before: null, after: fromRow(row) }),
    ]);
    if (insert?.meta.changes === 1) return { ok: true, value: fromRow(row), created: true };

    const same = await find(session, "id", id);
    if (same) return same.name === name && same.color === color ? { ok: true, value: same } : conflict(same);
    const taken = await find(session, "name_key", normalize(name));
    return taken ? conflict(taken) : invalid("id is already in use");
  }

  async function update(session: Session, id: string, input: Input): Promise<Result<T>> {
    const { db, userId, actor } = session;
    if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
    if (input.archived !== undefined && typeof input.archived !== "boolean") return invalid("archived must be true or false");
    const name = input.name === undefined ? undefined : nameFrom(input.name);
    if (name === null) return invalid(NAME_RULE);
    const color = !hasColor || input.color === undefined ? undefined : colorFrom(input.color);
    if (color === null) return invalid(COLOR_RULE);
    if (name === undefined && color === undefined && input.archived === undefined) return invalid("nothing to change");

    const before = await find(session, "id", id);
    if (!before) return notFound;
    if (before.version !== input.version) return conflict(before);
    if (before.role && input.archived) return invalid("this category cannot be archived");

    const now = new Date().toISOString();
    const after: T = {
      ...before,
      name: name ?? before.name,
      ...(color ? { color } : {}),
      archivedAt: input.archived === undefined ? before.archivedAt : input.archived ? (before.archivedAt ?? now) : null,
      updatedAt: now,
      version: before.version + 1,
    };
    // OR IGNORE: if another one has that name, the unique index leaves this one as it was.
    const [changed] = await db.batch([
      db
        .prepare(
          `UPDATE OR IGNORE ${table} SET name = ?, name_key = ?, ${hasColor ? "color = ?, " : ""}archived_at = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND user_id = ? AND version = ?`,
        )
        .bind(after.name, normalize(after.name), ...(hasColor ? [after.color] : []), after.archivedAt, now, id, userId, before.version),
      auditIfChanged(db, { userId, changedAt: now, actor, operation: "update", entity: table, entityId: id, before, after }),
    ]);
    if (changed?.meta.changes === 1) return { ok: true, value: after };

    const taken = await find(session, "name_key", normalize(after.name));
    if (taken && taken.id !== id) return conflict(taken);
    const current = await find(session, "id", id);
    return current ? conflict(current) : notFound;
  }

  return { list, create, update };
}

const NAME_RULE = `name must have between 1 and ${NAME_MAX} characters, with some letter or number`;
const COLOR_RULE = "color must be like #2f6fde";

function nameFrom(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length <= NAME_MAX && normalize(name) ? name : null;
}

function colorFrom(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}
