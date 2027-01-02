// The parts of an expense that are with somebody (docs/specs/split.md, ADR-0025): what the phone sends, checked, and then with
// the id of each person.

import { normalize } from "../web/rules/learned.js";
import { listPeople, PERSON_RULE, personName, personNamed } from "./people";
import { invalid } from "./result";
import type { Session } from "./users";

const SHARES_MAX = 20;

export interface Share {
  personId: string;
  /** In the currency of the expense and with its sign. */
  cents: number;
  /** It pays something that was owed; if not, it is a new debt. */
  settles: boolean;
  /** The one it pays, if he chose it; if not, the oldest ones (DEBT-06). */
  debtId: string | null;
}

/** Somebody he named, who may not be in his list yet. */
type Checked = Omit<Share, "personId"> & { personId: string | null; name: string };
type Invalid = ReturnType<typeof invalid>;

/** Nothing is saved here: an expense that is refused adds nobody. */
export async function checkShares(session: Session, value: unknown, amountCents: number | null): Promise<{ ok: true; value: Checked[] } | Invalid> {
  if (!Array.isArray(value) || value.length > SHARES_MAX) return invalid(`shares must be a list of up to ${SHARES_MAX}`);
  if (!value.length) return { ok: true, value: [] };
  if (amountCents === null) return invalid("without an amount there are no shares");
  const people = await listPeople(session);
  const shares: Checked[] = [];
  for (const one of value as unknown[]) {
    const { personId, person, cents, settles = false, debtId = null } = (one ?? {}) as Record<string, unknown>;
    const name = personId === undefined ? personName(person) : people.find(({ id }) => id === personId)?.name;
    if (!name) return invalid(personId === undefined ? PERSON_RULE : "that person does not exist");
    if (!Number.isInteger(cents) || Math.sign(cents as number) !== Math.sign(amountCents)) return invalid("cents must be an integer with the sign of the amount");
    if (typeof settles !== "boolean") return invalid("settles must be true or false");
    const known = people.find((other) => normalize(other.name) === normalize(name));
    shares.push({ personId: known?.id ?? null, name, cents: cents as number, settles, debtId: debtId as string | null });
  }
  if (new Set(shares.map(({ name }) => normalize(name))).size < shares.length) return invalid("each person goes once");
  if (Math.abs(shares.reduce((sum, { cents }) => sum + cents, 0)) > Math.abs(amountCents)) return invalid("the shares are more than the amount");
  for (const share of shares) if (share.debtId !== null && !(await canPay(session, share))) return invalid("debtId must be a debt with that person that it pays");
  return { ok: true, value: shares };
}

/** What goes out pays what he owes, and what comes in, what they owe him. */
async function canPay({ db, userId }: Session, { personId, cents, settles, debtId }: Checked): Promise<boolean> {
  if (!settles || typeof debtId !== "string" || !personId) return false;
  return !!(await db.prepare("SELECT id FROM debts WHERE id = ? AND user_id = ? AND person_id = ? AND side = ?").bind(debtId, userId, personId, cents > 0 ? "his" : "theirs").first());
}

/** With the id of each person; the ones he did not have are added. */
export async function savedShares(session: Session, checked: Checked[]): Promise<Share[]> {
  const shares: Share[] = [];
  for (const { personId, name, ...rest } of checked) shares.push({ personId: personId ?? (await personNamed(session, name)).id, ...rest });
  return shares;
}
