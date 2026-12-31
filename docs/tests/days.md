# Tests: days (`docs/specs/days.md`)

The totals, in `test/reading.test.ts`; the order and the limits of the month, in `test/expenses.test.ts`. The screen, on a
phone, in `e2e/days.spec.ts` (Playwright); its months and days, in `test/draft.test.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| DAY-01 (per day, cards apart) | DAY-01, DAY-02 each day has its count and its total… · DAY-01 from newest to oldest, by day and then by when they were loaded | |
| | DAY-01, DAY-02, DAY-04, DAY-05 a past month, day by day, with how many were with Mercado Pago (e2e) | What he sees: the days from newest to oldest, a column in the chart per day with expenses |
| DAY-02 (how many with Mercado Pago) | the first one of DAY-01 | Neither cash nor cards count there |
| DAY-03 (the ones to complete) | DAY-03 one to complete counts in the day, and without an amount it adds nothing | |
| | DAY-03 one to complete counts in its day, with its mark (e2e) | |
| DAY-04 (the month at the top) | DAY-04 the month has its count and its most expensive day | The day that adds up the most, not the one with the largest expense |
| DAY-05 (past months) | DAY-05 a month without expenses is empty… · DAY-05 the first and the last day are of that month and of no other | Also February 29 |
| | DAY-05 the months go back past the end of the year, with all their days | The list of months in January, and February 29 |
| | LOAD-07 without connection, the month has what was not sent yet (e2e) | A month that is not on the phone says so instead of looking empty |
| PWA-10 (small screens) | PWA-10 Días fits 320 px, with long details and big amounts (e2e) | |
| USD-01 (dollars count in pesos) | USD-01 dollars add up in pesos | |
| PHR-12 (what he is given back) | PHR-12 what he is given back subtracts from the total of the day, and is not in the chart | |
