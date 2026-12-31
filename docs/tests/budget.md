# Tests: the month and its budget (`docs/specs/budget.md`)

The numbers, in `test/month.test.ts`, on the pure rules of `web/rules/month.js` (ADR-0016). What is saved and what he sees
on the screen come with rows 12 and 13 of the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUD-07, BUD-08 (the month goes from one payday to the next) | BUD-07, BUD-08 … is in the month that starts on… | The first and the last day, and the month that is still open |
| BUD-09 (by calendar before the first one) | BUD-09 before the first one… · BUD-09 without any month… | The calendar month ends the day before the first payday; also February 29 |
| BUD-10 (what it suggests) | BUD-10 it suggests what he spent… · BUD-10 if he was given back more than he spent… | Spent, or estimated, or nothing |
| BUD-11 (the category is the sum) | BUD-05, BUD-11 each sub-category has its numbers… | |
| | BUD-11 whatever he spends and plans, the categories add up to everything | 200 invented months: nothing is lost nor counted twice |
| BUD-12 (without detail) | BUD-12 what goes straight to a category with sub-categories… · BUD-12 without an expense nor an estimate there… | The line apart, and when it is not there |
| BUD-03 (left to share out) | BUD-03, BUD-13, BUD-14 what is left to share out is the example of the spec · BUD-03 it goes below zero… | $310.000; the limit is exactly zero |
| BUD-13 (cards by hand), BUD-14 (savings) | the first one of BUD-03 | Both are subtracted |
| BUD-04 (adjusting, from now on) | BUD-04, BUD-05 an adjustment changes the adjusted plan… · BUD-04 an adjustment from now on is what it suggests… | The original plan stays; only "from now on" reaches the next month |
| BUD-05 (original, adjusted, spent, available) | the ones of BUD-04 and BUD-11 · BUD-05 what has no category yet… | |
| BUD-15 (by this point of the month) | BUD-15 half way through… · BUD-15 it is fast only when… · BUD-15 on … he should have spent… · BUD-15 a month that starts on the 31st… | The day it is counts; the 10% is exact; if he is paid late it does not go over the estimate |
| BUD-16 (paid all at once) | BUD-16 what is paid all at once has no pace… | |
| BUD-17 (cards do not count yet) | BUD-17 a purchase with a card does not count… | What he is given back subtracts |
| BUD-18 (another income) | BUD-18 another income raises what is left to share out | |
| BUD-19 (what was left of the month) | BUD-19 what was left of a month is what came in minus what went out… | It does not depend on what he had planned |
