# ADR-0023: A month is a row of `budgets`, and every estimate is a row that is never overwritten

- Status: Accepted (2026-12-31)
- Date: 2026-12-31

## Context
The month starts when he is paid, not on the 1st (BUD-01). He builds its budget before starting it, and it cannot start
below zero (BUD-03). During the month he adjusts, and the original plan is never overwritten (BUD-05).

## Decision
- **A month is a row of `budgets`:** the day he was paid, the salary, the cards and the savings. Its end is not stored: it
  is the day before the next one starts.
- **While he builds it, it is a draft** (`confirmed_at` empty), kept on the server. The previous month stays open until he
  confirms it. There is one draft at most.
- **Other incomes** are rows of their own, each one in its month (BUD-18).
- **Each estimate is a row.** While the month is a draft, a category has one, which changes. When it is confirmed they
  become the original plan, and from then on **an adjustment is a new row**, with its reason and whether it is "from now
  on". The first is the original plan and the last the adjusted one.
- **An expense does not say which month it is in.** It comes from its date, so correcting the day he was paid, or undoing
  "Cobré", moves the expenses by itself (BUD-07, BUD-08).
- **Spent, available and left over are computed** each time (ADR-0018, Totals and instalments are computed).
- Undoing a month hides it (ADR-0006, Soft delete only and an audit log written in the same transaction).

**Example.** Citas starts with $60.000 and on January 15 he raises it to $80.000 for a birthday: there are two rows.

## Consequences
- Every number of a past month can be explained: what was planned, what changed, when and why.
- A month is a few dozen rows, so computing it each time is cheap.
- An estimate has no `version`: it is only added, and in a draft the last one written stays.
- The API speaks of `budgets` because `/api/months/{month}` already is the calendar month of delivery 1.
