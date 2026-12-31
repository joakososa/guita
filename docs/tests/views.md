# Tests: what he sees in Mes (`docs/specs/views.md`)

The numbers are in `test/month.test.ts` and the screen in `e2e/month.spec.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| VIEW-04 (the budget by category) | VIEW-04 the pace of a category is the one of what it has inside… (`test/month.test.ts`) · VIEW-04, BUD-05 each category has its bar… (`e2e/month.spec.ts`) | What is paid all at once does not make it look fast; what the bar shows is also written |
| VIEW-04 (what each part of a bar is) | VIEW-04, BUD-05 each category has its bar… · BUD-20, BUD-21, BUD-22 what he has to pay with the card… (`e2e/month.spec.ts`) | Above the bars it names only the parts that are there |
| | VIEW-04, BUD-05, BUD-17 a category shows its sub-categories and its expenses… (`e2e/month.spec.ts`) | Only the ones of this month; correcting one from there comes back with the new numbers |
| VIEW-02 (deviations) | VIEW-02 the deviations are what he went over… · VIEW-02 the one he went over the most is first… | Each one is in its list by sub-category; going back to the same amount is not a deviation |
| VIEW-06 (where he spends the most) | VIEW-06 where he spends the most, compared with the previous month, without debts | From more to less, inside each category too |
| VIEW-07 (past months) | VIEW-07 an archived category is only there if that month had something in it · VIEW-07 an archived sub-category with expenses is still inside its category… | |
| VIEW-02, VIEW-06 (on the screen) | VIEW-06 where he spends the most… · VIEW-02 what did not go as planned… (`e2e/month.spec.ts`) | Each one in its place, with the amounts written, and touching it opens its category |
| VIEW-07 (on the screen) | VIEW-07 he sees a past month… (`e2e/month.spec.ts`) | It cannot be adjusted any more; taking out an old expense changes its numbers |
| VIEW-08 (Días with his months) | VIEW-08, BUD-09 they are his, from one payday to the next… · BUD-09 without any month of his… (`test/month.test.ts`) | The first calendar month ends the day before his first payday |
| | VIEW-08, BUD-09 Días shows his months… (`e2e/month.spec.ts`) · VIEW-08 the days of a month of his go on past the end of the year… (`test/draft.test.ts`) | An expense at each side of a payday is in its month |
| VIEW-05 (Vence), VIEW-09 (late, or it can still grow) | VIEW-05, VIEW-09, CRED-08, CRED-17 Vence shows what is due by date… · CRED-04, CRED-05, CRED-06, CRED-12 the statement of a card… (`e2e/credit.spec.ts`) | What is left to pay goes down when he marks one, and comes back when he undoes it |
