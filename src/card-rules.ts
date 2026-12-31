// His rules for buying with a card (CRED-07, CRED-18, ADR-0024). What goes against them is said by web/rules/credit.js.

import { auditIfChanged } from "./core/audit";
import { CENTS_MAX } from "./expenses";
import { conflict, invalid, type Result } from "./result";
import type { Session } from "./users";

interface CardRules {
  largeCents: number | null;
  limitCents: number | null;
  /** Whether a small one does not warn if it is in dollars, or if it repeats every month. */
  dollars: boolean;
  subscriptions: boolean;
  /** 0 until he sets them. */
  version: number;
}

const EMPTY: CardRules = { largeCents: null, limitCents: null, dollars: true, subscriptions: true, version: 0 };

export async function getCardRules({ db, userId }: Session): Promise<CardRules> {
  const row = await db
    .prepare("SELECT large_cents, limit_cents, dollars, subscriptions, version FROM card_rules WHERE user_id = ?")
    .bind(userId)
    .first<{ large_cents: number | null; limit_cents: number | null; dollars: number; subscriptions: number; version: number }>();
  return row ? { largeCents: row.large_cents, limitCents: row.limit_cents, dollars: row.dollars === 1, subscriptions: row.subscriptions === 1, version: row.version } : EMPTY;
}

export async function updateCardRules(session: Session, input: Record<string, unknown>): Promise<Result<CardRules>> {
  const { db, userId, actor } = session;
  if (!Number.isInteger(input.version)) return invalid("version (integer) is required");
  if (!["largeCents", "limitCents", "dollars", "subscriptions"].some((key) => input[key] !== undefined)) return invalid("nothing to change");
  const before = await getCardRules(session);
  if (before.version !== input.version) return conflict(before);
  const { largeCents = before.largeCents, limitCents = before.limitCents, dollars = before.dollars, subscriptions = before.subscriptions } = input;
  if (!isAmount(largeCents) || !isAmount(limitCents)) return invalid("largeCents and limitCents must be null or integers, more than 0");
  if (typeof dollars !== "boolean" || typeof subscriptions !== "boolean") return invalid("dollars and subscriptions must be true or false");

  const after: CardRules = { largeCents, limitCents, dollars, subscriptions, version: before.version + 1 };
  const now = new Date().toISOString();
  const [saved] = await db.batch([
    db
      .prepare(
        `INSERT INTO card_rules (user_id, large_cents, limit_cents, dollars, subscriptions, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET large_cents = excluded.large_cents, limit_cents = excluded.limit_cents,
           dollars = excluded.dollars, subscriptions = excluded.subscriptions, updated_at = excluded.updated_at, version = version + 1
         WHERE version = ?`,
      )
      .bind(userId, largeCents, limitCents, Number(dollars), Number(subscriptions), now, before.version),
    auditIfChanged(db, { userId, changedAt: now, actor, operation: before.version ? "update" : "create", entity: "card_rules", entityId: userId, before: before.version ? before : null, after }),
  ]);
  return saved?.meta.changes === 1 ? { ok: true, value: after } : conflict(await getCardRules(session));
}

const isAmount = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && (value as number) > 0 && (value as number) <= CENTS_MAX);
