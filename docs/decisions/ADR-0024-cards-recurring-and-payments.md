# ADR-0024: What is stored of the cards, the recurring expenses and the payments, and what is calculated

- Status: Accepted (2026-12-31)
- Date: 2026-12-31

## Context
A card purchase is paid later, in one or several months (CRED-01), and a payment counts in the month he makes it (CRED-08).
The dates of a card and the amount of a recurring expense change with time, and the previous months keep theirs (CRED-02,
CRED-03). ADR-0018 (Totals and instalments are computed; dated values hold from a month on) already says how.

## Decision
- **`cards`** also says whose it is; empty means his own (CRED-12).
- **`card_dates`: one row per change**, with the month from which it holds: closing day, due day and, if he wants, the day he
  pays the dollars. Without that day, the dollars are due with the pesos.
- **`recurring`: one row per recurring expense**, with its category, payment method and optional day. It has no end: when he
  stops it, the last month is written, and it can be brought back. Its amounts are in **`recurring_amounts`**, one row per
  change, with the month from which each one holds.
- **`payments`: a row only when he marks a payment as made:** what it was (a card's statement, in pesos or in dollars, or a
  recurring expense), of which month, which day he paid it and, if it was not what the app said, how many pesos it cost.
  Undoing it hides it (ADR-0006, Soft delete only and an audit log written in the same transaction).
- **`statement_charges`:** the taxes and charges of a statement, a single amount (CRED-06).
- **`card_rules`:** one row per person with his rules (CRED-07).
- **An expense** says its first statement only if its instalments come from before Guita (CRED-14).
- **Not stored:** instalments, statements, due dates and totals. `web/rules/credit.js` computes them each time (ADR-0016,
  Money rules in one module shared by the phone and the server).
- **The month of a statement is the one it closes in**, everywhere. It is its name for the code, and does not change if the
  due day does; on the screen he sees the due date.
- **A budget says whether its cards are inside the estimates** or are the amount he wrote by hand (BUD-23).

**Example.** The card "Azul" closes on the 25th and is due on the 5th, from January. In March the closing day changes: there
are two rows, and what he bought in February does not move.

## Consequences
- Correcting a purchase fixes all its months at once, also the ones he already paid: a statement marked as paid can change
  its total if a purchase is loaded late.
- Computing a month reads all the card purchases, not only the ones of that month: a few hundred rows a year.
