// Everything that is owed (DEBT-01, DEBT-02): what he lent and what he owes, and what he bought with somebody else's card
// (DEBT-07).

import { cardDebtsOf } from "../web/rules/debts.js";
import { movementsOf } from "./debts";
import { cards } from "./lists";
import { listPayments } from "./payments";
import { today } from "./today";
import type { Session } from "./users";

export async function whatIsOwed(session: Session) {
  const [{ debts, items }, itsCards] = await Promise.all([movementsOf(session), cards.list(session)]);
  return { debts, items: [...items, ...cardDebtsOf(await listPayments(session), itsCards, today())] };
}
