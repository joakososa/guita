# Tests: days (`docs/specs/days.md`)

The totals, in `test/reading.test.ts`; the order and the limits of the month, in `test/expenses.test.ts`. The screen and its
chart come with row 7 of the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| DAY-01 (per day, cards apart) | DAY-01, DAY-02 each day has its count and its total… · DAY-01 from newest to oldest, by day and then by when they were loaded | |
| DAY-02 (how many with Mercado Pago) | the first one of DAY-01 | Neither cash nor cards count there |
| DAY-03 (the ones to complete) | DAY-03 one to complete counts in the day, and without an amount it adds nothing | |
| DAY-04 (the month at the top) | DAY-04 the month has its count and its most expensive day | The day that adds up the most, not the one with the largest expense |
| DAY-05 (past months) | DAY-05 a month without expenses is empty… · DAY-05 the first and the last day are of that month and of no other | Also February 29 |
| USD-01 (dollars count in pesos) | USD-01 dollars add up in pesos | |
| PHR-12 (what he is given back) | PHR-12 what he is given back subtracts from the total of the day, and is not in the chart | |
