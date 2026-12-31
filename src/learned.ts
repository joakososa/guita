// What the app learns from each expense: one row per detail and per word (ADR-0021).

import { normalize, wordsOf } from "../web/rules/learned.js";
import type { Session } from "./users";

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
