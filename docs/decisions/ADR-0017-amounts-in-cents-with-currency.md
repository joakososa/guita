# ADR-0017: Amounts in cents, with their currency

- Status: Accepted (2026-12-27, in the plan)
- Date: 2026-12-28

## Context
Adding decimals in floating point gives wrong cents. There are expenses in pesos and in dollars, and a dollar expense
counts in pesos in its category (USD-01, it keeps the amount in dollars, the rate and its value in pesos).

## Decision
- Every amount is an **integer number of cents** plus its currency (`ARS` or `USD`), in the database, the API and the rules.
- An expense in dollars also keeps the **rate used** and its **value in pesos**, both fixed when it is saved. A later
  change in the rate does not touch it.
- When a card's dollars are paid (delivery 3), the **real pesos** he paid are kept too and replace the estimated value in
  the totals. The estimate is not lost.
- Rounding happens in one place, the rules module (ADR-0016, Money rules in one module shared by the phone and the server).

## Consequences
- It is always possible to see where a number in pesos came from.
- Only the screen turns cents into "$14.000".
