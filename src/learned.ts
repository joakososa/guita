// What the app learns from each expense: one row per detail and per word (ADR-0021).

import { normalize, wordsOf } from "../web/rules/learned.js";
import { auditIfChanged } from "./core/audit";
import { invalid, notFound, type Result } from "./result";
import type { Session } from "./users";

export interface Learned {
  id: string;
  kind: "phrase" | "word";
  text: string;
  categoryId: string;
  ambiguous: boolean;
  forgotten: boolean;
  updatedAt: string;
}

interface Row {
  id: string;
  kind: Learned["kind"];
  text: string;
  category_id: string;
  ambiguous: number;
  updated_at: string;
  forgotten_at: string | null;
}

const fromRow = (row: Row): Learned => ({
  id: row.id,
  kind: row.kind,
  text: row.text,
  categoryId: row.category_id,
  ambiguous: row.ambiguous === 1,
  forgotten: row.forgotten_at !== null,
  updatedAt: row.updated_at,
});

/** Everything in use or, with `since`, what changed from that moment on, the forgotten ones too. */
export async function listLearned({ db, userId }: Session, since?: string): Promise<Result<Learned[]>> {
  const from = since === undefined ? null : new Date(since);
  if (from && Number.isNaN(from.getTime())) return invalid("since must be a date and time");
  const { results } = await db
    .prepare(`SELECT * FROM learned WHERE user_id = ? AND ${from ? "updated_at >= ?" : "forgotten_at IS NULL"} ORDER BY text, kind`)
    .bind(userId, ...(from ? [from.toISOString()] : []))
    .all<Row>();
  return { ok: true, value: results.map(fromRow) };
}

/** Stops using it (LRN-04). The next expense with that text teaches it again. */
export async function forget({ db, userId, actor }: Session, id: string, input: Record<string, unknown>): Promise<Result<Learned>> {
  if (input.forgotten !== true) return invalid("forgotten must be true");
  const find = db.prepare("SELECT * FROM learned WHERE id = ? AND user_id = ?").bind(id, userId);
  const row = await find.first<Row>();
  if (!row) return notFound;
  const before = fromRow(row);
  if (before.forgotten) return { ok: true, value: before };
  const now = new Date().toISOString();
  const after = { ...before, ambiguous: false, forgotten: true, updatedAt: now };
  await db.batch([
    db
      .prepare("UPDATE learned SET forgotten_at = ?, ambiguous = 0, updated_at = ? WHERE id = ? AND user_id = ? AND forgotten_at IS NULL")
      .bind(now, now, id, userId),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: "delete", entity: "learned", entityId: id, before, after }),
  ]);
  return { ok: true, value: after };
}

/**
 * The statements that learn the category of an expense, to run in the same batch that saves it. They do nothing if the
 * expense was not saved with that version.
 *
 * The last category counts (LRN-03). A word becomes ambiguous (LRN-02) only if some other detail still learned with its
 * previous category has it: correcting an expense does not make its own words ambiguous.
 */
export function learnFrom(
  { db, userId }: Session,
  expense: { id: string; version: number; detail: string; categoryId: string },
  now: string,
): D1PreparedStatement[] {
  const phrase = normalize(expense.detail);
  if (!phrase) return [];
  // The phrase goes first: its words look at it.
  const texts = [["phrase", phrase], ...wordsOf(expense.detail).map((word) => ["word", word])] as const;
  return texts.map(([kind, text]) =>
    db
      .prepare(
        `INSERT INTO learned (id, user_id, kind, text, category_id, created_at, updated_at)
         SELECT ?, user_id, ?, ?, category_id, ?, ? FROM expenses WHERE id = ? AND user_id = ? AND version = ? AND updated_at = ?
         ON CONFLICT (user_id, kind, text) DO UPDATE SET
           ambiguous = forgotten_at IS NULL AND kind = 'word' AND EXISTS (
             SELECT 1 FROM learned other
             WHERE other.user_id = learned.user_id AND other.kind = 'phrase' AND other.category_id = learned.category_id
               AND other.forgotten_at IS NULL AND instr(' ' || other.text || ' ', ' ' || learned.text || ' ') > 0),
           category_id = excluded.category_id, updated_at = excluded.updated_at, forgotten_at = NULL
         WHERE forgotten_at IS NOT NULL OR (ambiguous = 0 AND category_id <> excluded.category_id)`,
      )
      .bind(crypto.randomUUID(), kind, text, now, now, expense.id, userId, expense.version, now),
  );
}
