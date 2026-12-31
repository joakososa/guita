# ADR-0018: Totals and instalments are computed; dated values hold from a month on

- Status: Accepted (2026-12-27, in the plan)
- Date: 2026-12-28

## Context
A purchase in instalments touches several months, and a card's dates or a subscription's amount change with time. Storing
one row per instalment, or overwriting a value, makes a correction leave old numbers behind.

## Decision
- **Nothing that can be computed is stored:** neither totals nor one row per instalment. They come from the purchase each
  time.
- Values that change with time (closing and due dates of a card, amount of a recurring expense) are stored **with the
  month from which they hold**. Changing one adds a value from that month on; the previous months keep theirs.

## Consequences
- Correcting a purchase fixes all its months at once.
- The volume of one person is small: computing a month reads a few hundred rows.
- Delivery 1 calculates nothing of this yet, but it already keeps the card and the number of instalments of each purchase
  (LOAD-08, a card purchase keeps which card and how many instalments). So when the cards arrive in delivery 3, the
  purchases loaded before fall in their months by themselves, with nothing to load again.
