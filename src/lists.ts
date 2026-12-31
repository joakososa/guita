// His categories and his cards (docs/specs/categories.md, docs/specs/cards.md): two lists of names that work the same,
// except that a category also has a colour, key words, maybe a role, and may be inside another one (ADR-0022).

import { normalize } from "../web/rules/learned.js";
import { auditIfChanged } from "./core/audit";
import { conflict, idFrom, invalid, notFound, type Result } from "./result";
import type { Session } from "./users";

const NAME_MAX = 40;
const KEYWORDS_MAX = 30;

export interface Card {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  archivedAt: string | null;
}

export interface Category extends Card {
  /** The one of its category, if it is a sub-category. */
  color: string;
  role: "debt" | "card_charges" | null;
  parentId: string | null;
  keywords: string[];
  /** False in what is paid all at once (BUD-16). */
  paced: boolean;
}

interface Row {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  version: number;
  archived_at: string | null;
}

interface CategoryRow extends Row {
  color: string;
  parent_color: string | null;
  role: Category["role"];
  parent_id: string | null;
  keywords: string;
  paced: number;
}

type Input = Record<string, unknown>;

/** What only categories have. */
type Extra = Pick<Category, "color" | "parentId" | "keywords" | "paced">;

/** What makes one list different from the other. */
interface Kind<T extends Card> {
  table: "categories" | "cards";
  select: string;
  fromRow: (row: Row) => T;
  /** The rest of what is saved, checked: from what he sends and, in a change, how it was. Undefined if nothing changes. */
  extraOf: (session: Session, id: string, input: Input, before: T | null) => Promise<Result<Partial<Extra> | undefined>>;
  /** The columns of that rest. */
  columnsOf: (item: T) => Record<string, string | number | null>;
  /** The ones that go with it when it is archived or brought back. */
  insideOf: (session: Session, item: T) => Promise<T[]>;
}

interface List<T> {
  list: (session: Session) => Promise<T[]>;
  create: (session: Session, input: Input) => Promise<Result<T>>;
  update: (session: Session, id: string, input: Input) => Promise<Result<T>>;
}

const cardFrom = (row: Row): Card => ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  version: row.version,
  archivedAt: row.archived_at,
});

function categoryFrom(row: Row): Category {
  const { color, parent_color, role, parent_id, keywords, paced } = row as CategoryRow;
  return { ...cardFrom(row), color: parent_color ?? color, role, parentId: parent_id, keywords: JSON.parse(keywords) as string[], paced: paced === 1 };
}

export const cards = listOf<Card>({
  table: "cards",
  select: "SELECT c.* FROM cards c",
  fromRow: cardFrom,
  extraOf: async () => ({ ok: true, value: undefined }),
  columnsOf: () => ({}),
  insideOf: async () => [],
});

export const categories: List<Category> = listOf<Category>({
  table: "categories",
  select: "SELECT c.*, p.color AS parent_color FROM categories c LEFT JOIN categories p ON p.id = c.parent_id",
  fromRow: categoryFrom,
  extraOf: categoryExtra,
  columnsOf: ({ color, parentId, keywords, paced }) => ({ color, parent_id: parentId, keywords: JSON.stringify(keywords), paced: Number(paced) }),
  insideOf: async (session, { id }) => (await categories.list(session)).filter(({ parentId }) => parentId === id),
});

async function categoryExtra(session: Session, id: string, input: Input, before: Category | null): Promise<Result<Extra | undefined>> {
  if (before && [input.color, input.parentId, input.keywords, input.paced].every((value) => value === undefined)) return { ok: true, value: undefined };
  const paced = input.paced ?? before?.paced ?? true;
  if (typeof paced !== "boolean") return invalid("paced must be true or false");
  const all = await categories.list(session);

  const parentId = input.parentId === undefined ? (before?.parentId ?? null) : input.parentId;
  const parent = parentId === null ? null : all.find((one) => one.id === parentId);
  if (parent === undefined) return invalid("parentId is not one of his categories");
  if (parent && input.parentId !== undefined) {
    // Only one level (CAT-07), and the two that always exist stay as they are (CAT-06).
    if (parent.id === id || parent.parentId || parent.archivedAt || parent.role) return invalid("that category cannot have sub-categories");
    if (before?.role || all.some((one) => one.parentId === id)) return invalid("this category cannot go inside another one");
  }

  if (before && parent && input.color !== undefined) return invalid("a sub-category has the colour of its category");
  const color = parent ? parent.color : input.color === undefined && before ? before.color : colorFrom(input.color);
  if (!color) return invalid("color must be like #2f6fde");

  const keywords = input.keywords === undefined ? (before?.keywords ?? []) : keywordsFrom(input.keywords);
  if (!keywords) return invalid(`keywords must be up to ${KEYWORDS_MAX} texts, each like a name`);
  const keys = new Set(keywords.map(normalize));
  const taken = input.keywords === undefined ? undefined : all.find((one) => one.id !== id && one.keywords.some((word) => keys.has(normalize(word))));
  return taken ? conflict(taken) : { ok: true, value: { color, parentId: parent?.id ?? null, keywords, paced } };
}

function listOf<T extends Card & Partial<Category>>({ table, select, fromRow, extraOf, columnsOf, insideOf }: Kind<T>): List<T> {
  async function find({ db, userId }: Session, column: "id" | "name_key", value: string): Promise<T | null> {
    const row = await db.prepare(`${select} WHERE c.user_id = ? AND c.${column} = ?`).bind(userId, value).first<Row>();
    return row ? fromRow(row) : null;
  }

  /** All of them, the archived ones too: their expenses keep them (CAT-04). */
  async function list({ db, userId }: Session): Promise<T[]> {
    const { results } = await db.prepare(`${select} WHERE c.user_id = ? ORDER BY c.name_key`).bind(userId).all<Row>();
    return results.map(fromRow);
  }

  async function create(session: Session, input: Input): Promise<Result<T>> {
    const { db, userId, actor } = session;
    const id = idFrom(input.id);
    if (!id) return invalid("id must be a UUID");
    const name = nameFrom(input.name);
    if (!name) return invalid(NAME_RULE);
    const extra = await extraOf(session, id, input, null);
    if (!extra.ok) return extra as Result<T>;

    const now = new Date().toISOString();
    const base: Card = { id, name, createdAt: now, updatedAt: now, version: 1, archivedAt: null };
    const item = { ...base, ...(extra.value && { ...extra.value, role: null }) } as T;
    const columns = { id, user_id: userId, name, name_key: normalize(name), created_at: now, updated_at: now, ...columnsOf(item) };
    const [insert] = await db.batch([
      db
        .prepare(`INSERT OR IGNORE INTO ${table} (${Object.keys(columns).join(", ")}) VALUES (${Object.keys(columns).map(() => "?").join(", ")})`)
        .bind(...Object.values(columns)),
      auditIfChanged(db, { userId, changedAt: now, actor, operation: "create", entity: table, entityId: id, before: null, after: item }),
    ]);
    if (insert?.meta.changes === 1) return { ok: true, value: item, created: true };

    const same = await find(session, "id", id);
    if (same) return isSame(same, item) ? { ok: true, value: same } : conflict(same);
    const taken = await find(session, "name_key", normalize(name));
    return taken ? conflict(taken) : invalid("id is already in use");
  }

  const isSame = (a: T, b: T) => a.name === b.name && JSON.stringify(columnsOf(a)) === JSON.stringify(columnsOf(b));

  async function update(session: Session, id: string, input: Input): Promise<Result<T>> {
    const { db, userId, actor } = session;
    if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
    if (input.archived !== undefined && typeof input.archived !== "boolean") return invalid("archived must be true or false");
    const name = input.name === undefined ? undefined : nameFrom(input.name);
    if (name === null) return invalid(NAME_RULE);

    const before = await find(session, "id", id);
    if (!before) return notFound;
    if (before.version !== input.version) return conflict(before);
    const extra = await extraOf(session, id, input, before);
    if (!extra.ok) return extra as Result<T>;
    if (name === undefined && !extra.value && input.archived === undefined) return invalid("nothing to change");
    if (before.role && input.archived) return invalid("this category cannot be archived");

    const now = new Date().toISOString();
    const after: T = {
      ...before,
      ...extra.value,
      name: name ?? before.name,
      archivedAt: input.archived === undefined ? before.archivedAt : input.archived ? (before.archivedAt ?? now) : null,
      updatedAt: now,
      version: before.version + 1,
    };
    if (after.parentId && before.archivedAt && !after.archivedAt && (await find(session, "id", after.parentId))?.archivedAt) {
      return invalid("its category is archived");
    }

    const columns = { name: after.name, name_key: normalize(after.name), archived_at: after.archivedAt, updated_at: now, ...columnsOf(after) };
    const [changed] = await db.batch([
      // OR IGNORE: if another one has that name, the unique index leaves this one as it was.
      db
        .prepare(
          `UPDATE OR IGNORE ${table} SET ${Object.keys(columns).map((column) => `${column} = ?`).join(", ")}, version = version + 1
           WHERE id = ? AND user_id = ? AND version = ?`,
        )
        .bind(...Object.values(columns), id, userId, before.version),
      auditIfChanged(db, { userId, changedAt: now, actor, operation: "update", entity: table, entityId: id, before, after }),
      ...(await withIt(session, before, after)),
    ]);
    if (changed?.meta.changes === 1) return { ok: true, value: after };

    const taken = await find(session, "name_key", normalize(after.name));
    if (taken && taken.id !== id) return conflict(taken);
    const current = await find(session, "id", id);
    return current ? conflict(current) : notFound;
  }

  /**
   * What is inside goes with it when it is archived; when it is brought back, so are the ones archived with it, which have
   * its same time (CAT-07). Only if the change before them, in the same batch, was saved.
   */
  async function withIt(session: Session, before: T, after: T): Promise<D1PreparedStatement[]> {
    const { db, userId, actor } = session;
    if (!!before.archivedAt === !!after.archivedAt) return [];
    const inside = (await insideOf(session, before)).filter(({ archivedAt }) => archivedAt === before.archivedAt);
    return inside.flatMap((one) => {
      const changed: T = { ...one, archivedAt: after.archivedAt, updatedAt: after.updatedAt, version: one.version + 1 };
      return [
        db
          .prepare(
            `UPDATE ${table} SET archived_at = ?, updated_at = ?, version = version + 1 WHERE id = ? AND user_id = ? AND version = ?
             AND EXISTS (SELECT 1 FROM ${table} WHERE id = ? AND version = ? AND updated_at = ?)`,
          )
          .bind(changed.archivedAt, changed.updatedAt, one.id, userId, one.version, after.id, after.version, after.updatedAt),
        auditIfChanged(db, { userId, changedAt: changed.updatedAt, actor, operation: "update", entity: table, entityId: one.id, before: one, after: changed }),
      ];
    });
  }

  return { list, create, update };
}

const NAME_RULE = `name must have between 1 and ${NAME_MAX} characters, with some letter or number`;

function nameFrom(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length <= NAME_MAX && normalize(name) ? name : null;
}

function colorFrom(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

/** Each one once, although it is written in two ways. Null if any of them is not like a name. */
function keywordsFrom(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > KEYWORDS_MAX) return null;
  const words = new Map<string, string>();
  for (const one of value) {
    const word = nameFrom(one);
    if (!word) return null;
    if (!words.has(normalize(word))) words.set(normalize(word), word);
  }
  return [...words.values()];
}
