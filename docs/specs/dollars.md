# Spec: Expenses in dollars (`USD`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0017 (Amounts in cents, with their currency), ADR-0020 (Dollar rate: Bancor and Ciudad, with the last one as fallback)
- Tests: recorded in `docs/tests/dollars.md` (with the code)

An expense in dollars is one more expense of its category. The dollars are kept, and it counts in pesos.

| Id | Requirement |
| --- | --- |
| USD-01 | An expense in dollars keeps the amount in dollars, the rate and its value in pesos. In its category and in the totals it counts in pesos. |
| USD-02 | It uses the cheapest official dollar to buy between Bancor and Ciudad, and shows from which bank and which day it is. |
| USD-03 | If today's rate cannot be obtained, it uses the last one it has and says so. If it has none, it asks him for it. |
| USD-04 | He can set the rate by hand in an expense. |
