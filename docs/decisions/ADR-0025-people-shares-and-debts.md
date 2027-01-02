# ADR-0025: People, the parts of an expense and debts: money that moved apart from what is only owed

- Status: Accepted (2027-01-02)
- Date: 2027-01-02

## Context
He lends, borrows, splits expenses and buys with somebody else's card, and wants to see how much is left with each person
(DEBT-01, DEBT-02, DEBT-07, EXP-05). Some of that moves money and has to count in the month; some of it does not, like a ticket
somebody paid for him (DEBT-04) or what was owed from before (DEBT-08).

## Decision
- **`people`: one row per person,** with the name he uses. Nobody is added apart: naming somebody in an expense, a debt or a
  card adds them. The owner of a card becomes one of them, so correcting a name corrects it everywhere.
- **Money that moved is always an expense**, as until now, and says which part is with somebody: a list in the same row, like
  the key words of a category (ADR-0022). Each part says who, how much, and whether it is a new debt or pays one. The rest is
  his.
- **`debts`: only what is owed without any money having moved:** who owes, how much, since when, until when, what it was and
  in which category it will count.
- **How much is left is not stored** (ADR-0018, Totals and instalments are computed). `web/rules/debts.js` computes it: each
  payment goes to the debt he chose or, if he did not, to the oldest one (DEBT-06).
- **What is owed for somebody else's card** comes from its payments (ADR-0024) and is not stored either.

**Example.**

| What he loads | Expense | The part with somebody | Debt |
| --- | --- | --- | --- |
| Dinner of $60.000, Juan and Caro owe him $20.000 each | $60.000 | Juan $20.000, Caro $20.000 | |
| "Juan me devolvió 20 mil" | −$20.000 | Juan −$20.000, pays | |
| "le debo 50 mil a Pablo", a ticket | | | Pablo $50.000, in Salidas |
| "le pagué 50 mil a Pablo" | $50.000 | Pablo $50.000, pays | |

Juan and Pablo end in zero. Salidas counts $20.000 of the dinner and, when he pays Pablo, the $50.000 of the ticket.

## Consequences
- Correcting or discarding an expense corrects the debts by itself.
- To know where a payment to somebody counts, all the movements with that person are read, not only the ones of the month.
- What was loaded with "le presté" before this has no person, so it stays in the category Deuda and does not appear as a debt.
