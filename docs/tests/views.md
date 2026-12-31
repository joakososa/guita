# Tests: what he sees in Mes (`docs/specs/views.md`)

The numbers are in `test/month.test.ts` and the screen in `e2e/month.spec.ts`. What is left of the screen comes with row 13c of
the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| VIEW-04 (the budget by category) | VIEW-04 the pace of a category is the one of what it has inside… (`test/month.test.ts`) · VIEW-04, BUD-05 each category has its bar… (`e2e/month.spec.ts`) | What is paid all at once does not make it look fast; what the bar shows is also written |
| | VIEW-04, BUD-05, BUD-17 a category shows its sub-categories and its expenses… (`e2e/month.spec.ts`) | Only the ones of this month; correcting one from there comes back with the new numbers |
| VIEW-02 (deviations) | VIEW-02 the deviations are what he went over… · VIEW-02 the one he went over the most is first… | Each one is in its list by sub-category; going back to the same amount is not a deviation |
| VIEW-06 (where he spends the most) | VIEW-06 where he spends the most, compared with the previous month, without debts | From more to less, inside each category too |
| VIEW-07 (past months) | VIEW-07 an archived category is only there if that month had something in it · VIEW-07 an archived sub-category with expenses is still inside its category… | |
