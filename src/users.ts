// Whose data it is (ADR-0019). Every read and write takes a `Session`, and its user id never comes from the client.

import type { Actor } from "./core/audit";
import { normalize } from "../web/rules/learned.js";

export interface Session {
  db: D1Database;
  userId: string;
  actor: Actor;
}

/** The two categories that always exist (CAT-06). Joaquin can change their name and colour, like any other. */
const FIXED_CATEGORIES = [
  { role: "debt", name: "Deuda", color: "#7a6a5c" },
  { role: "card_charges", name: "Cargos de tarjeta", color: "#8a8f98" },
];

/** The session of an email already verified by Access. The first time, it creates the user with their two categories. */
export async function openSession(db: D1Database, email: string, actor: Actor): Promise<Session> {
  const find = db.prepare("SELECT id FROM users WHERE email = ?").bind(email);
  const known = await find.first<string>("id");
  if (known) return { db, userId: known, actor };

  // Several requests can arrive at once the first time: only one creates, and all of them read the same user.
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?)").bind(crypto.randomUUID(), email, now),
    ...FIXED_CATEGORIES.map(({ role, name, color }) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO categories (id, user_id, name, name_key, color, role, created_at, updated_at)
           SELECT ?, id, ?, ?, ?, ?, ?, ? FROM users WHERE email = ?`,
        )
        .bind(crypto.randomUUID(), name, normalize(name), color, role, now, now, email),
    ),
  ]);
  const userId = await find.first<string>("id");
  if (!userId) throw new Error("The user could not be created");
  return { db, userId, actor };
}
