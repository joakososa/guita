# Tests: the month and its budget (`docs/specs/budget.md`)

The numbers, in `test/month.test.ts`, on the pure rules of `web/rules/month.js` (ADR-0016). What is saved, through the API,
in `test/budgets.test.ts` and `test/incomes.test.ts` (second table). What he sees on the screen comes with row 13 of the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUD-07, BUD-08 (the month goes from one payday to the next) | BUD-07, BUD-08 … is in the month that starts on… | The first and the last day, and the month that is still open |
| BUD-09 (by calendar before the first one) | BUD-09 before the first one… · BUD-09 without any month… | The calendar month ends the day before the first payday; also February 29 |
| BUD-10 (what it suggests) | BUD-10 it suggests what he spent… · BUD-10 if he was given back more than he spent… | Spent, or estimated, or nothing |
| BUD-11 (the category is the sum) | BUD-05, BUD-11 each sub-category has its numbers… | |
| | BUD-11 whatever he spends and plans, the categories add up to everything | 200 invented months: nothing is lost nor counted twice |
| BUD-12 (without detail) | BUD-12 what goes straight to a category with sub-categories… · BUD-12 without an expense nor an estimate there… | The line apart, and when it is not there |
| BUD-03 (left to share out) | BUD-03, BUD-14 what is left to share out is the example of the spec · BUD-03 it goes below zero… | $460.000; the limit is exactly zero |
| BUD-14 (savings) | the first one of BUD-03 | They are subtracted |
| BUD-04 (adjusting, from now on) | BUD-04, BUD-05 an adjustment changes the adjusted plan… · BUD-04 an adjustment from now on is what it suggests… | The original plan stays; only "from now on" reaches the next month |
| BUD-05 (original, adjusted, spent, available) | the ones of BUD-04 and BUD-11 · BUD-05 what has no category yet… | |
| BUD-15 (by this point of the month) | BUD-15 half way through… · BUD-15 it is fast only when… · BUD-15 on … he should have spent… · BUD-15 a month that starts on the 31st… | The day it is counts; the 10% is exact; if he is paid late it does not go over the estimate |
| BUD-16 (paid all at once) | BUD-16 what is paid all at once has no pace… | |
| BUD-17 (cards do not count yet) | BUD-17 a purchase with a card does not count… | What he is given back subtracts |
| BUD-18 (another income) | BUD-18 another income raises what is left to share out | |
| BUD-19 (what was left of the month) | BUD-19 what was left of a month is what came in minus what went out… | It does not depend on what he had planned |
| BUD-20 (the cards are inside the estimates) | BUD-20, BUD-22 the estimate includes them… · BUD-20 the cards are not subtracted apart | They are not subtracted twice |
| BUD-21 (what it suggests if more is committed) | BUD-21 it suggests what is committed if it is more | |
| BUD-22 (spent and committed, apart) | BUD-22 paying it moves it… · a committed amount in a category without an estimate… · 'vas rápido' only looks at the rest · if what is committed is more than the estimate… | Paying a statement does not change what is left nor the pace |

What is saved (`test/budgets.test.ts`; BUD-16, BUD-18 and BUD-19 in `test/incomes.test.ts`):

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUD-01 (the month starts with "Cobré") | BUD-01, BUD-03 it is a draft until he starts it… · BUD-01 there is one draft at a time… · BUD-01 a month … is refused | The previous month stays open until the new one starts; a retry does not repeat it |
| BUD-02 (a proposed budget), BUD-10 | BUD-02, BUD-10 the draft comes with what he spent… · BUD-02 the first month starts empty… · BUD-02 changing an estimate of the draft replaces it · BUD-02 in a draft an estimate has no reason… | Also what went straight to a category; what was spent since the new payday is not of the previous month |
| BUD-03 (it does not start below zero) | BUD-03, BUD-14 the example of the spec leaves $460.000… · BUD-03 the same change that starts it… · BUD-03 an adjustment can leave it below zero… | One peso over is refused and nothing is lost; once started, it is allowed |
| BUD-04 (adjusting), BUD-05 | BUD-04, BUD-05 an adjustment is another row… · BUD-04 from now on… · BUD-04 sending an adjustment again… · BUD-04 an estimate … is refused | |
| BUD-07 (the day he was paid) | BUD-07 an expense is in the month of its date… · BUD-07 a month cannot start before the previous one… | Correcting the day moves the expenses by itself |
| BUD-08 (undoing) | BUD-08 undoing Cobré gives its expenses back… · BUD-08 only the last month can be undone… | It can be brought back with all it had |
| VIEW-07 (past months) | VIEW-07 a month that ended keeps its plan… | Correcting an old expense changes that month's numbers |
| BUD-17 (cards do not count yet) | BUD-17 a purchase with a card and a discarded one do not count | |
| BUD-16 (paid all at once) | BUD-16 the pace of a category can be turned off and on | It is kept when something else changes |
| BUD-18 (another income) | BUD-18 it raises what is left to share out… · BUD-01, BUD-18 the salary of the month stays apart… · BUD-03, BUD-18 with another income, a draft… | |
| | BUD-18 it can be corrected, taken out and put back · BUD-18 sending it again… · BUD-18 a month that ended… · BUD-18 an income with … is refused | |
| BUD-19 (what was left of the month) | BUD-19 the new month says how much was left… · BUD-19 the first month has nothing before it | It is never added by itself, and only once if he adds it |
| BUD-20, BUD-21, BUD-22 (the cards inside) | BUD-20, BUD-21, BUD-22 February has the statement and the rent inside… (`test/payments.test.ts`, like the one below) | It suggests at least what is committed, subtracts it once, and paying it moves it to what was spent |
| BUD-24 (what he had paid before "Cobré") | BUD-24 what he says he had paid stays in the month that ends | It changes what was left of that month. |
| BUD-24 (the question) | BUD-24, CRED-19 at Cobré he says what he had already paid… (`e2e/credit.spec.ts`) · BUD-24 asks about what was due before today… · BUD-24 what he says he had paid keeps its day… (`test/credit.test.ts`) | What he marks stays in the month that ends, with what the dollars cost, and the rest goes to the new one |
| ADR-0005, ADR-0006, ADR-0019 | The three of "Safety" · ADR-0005 the change … is refused | Old versions, the record of changes, and somebody else's month; also with the incomes |

On the screen (`e2e/month.spec.ts`, each test with somebody new, so that nobody has months from another test):

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUD-01, BUD-03, BUD-11 | BUD-01, BUD-03, BUD-11 the first month… | From "Cobré" to the month started, with the example of the spec |
| BUD-02, BUD-10, BUD-19 | BUD-02, BUD-10, BUD-19 the next month comes with suggestions… | What he estimated and spent next to each field; what was left is added only with his tap |
| BUD-03 (it does not start below zero) | BUD-03 below zero it says how much to cut… | It says so while he writes, he can leave and come back, and with exactly zero it starts |
| BUD-07, BUD-08 | BUD-07, BUD-08 while he builds it he can correct the day, and leave it | Leaving it can be undone too |
| BUD-05, BUD-17 | VIEW-04, BUD-05 each category has its bar… | It says when a card purchase counts |
| BUD-20, BUD-21, BUD-22 | BUD-20, BUD-21, BUD-22 what he has to pay with the card is inside each category… | From building the month to spending in it: suggested, subtracted once, and apart from what he spent |
| BUD-04, BUD-05 | BUD-04, BUD-05 he adjusts a sub-category from now on… · BUD-04 he adds an estimate where there was none | The original plan and the reason stay in sight; something that is not an amount is not saved |
| BUD-16 (paid all at once) | BUD-16 what is paid all at once stops saying… | Turning it off is not an adjustment |
| BUD-18 (another income) | BUD-18 another income is added to the month without closing it… · BUD-18 he corrects another income and takes it out… | "Cobré" asks what it was; what he adds is left to share out |
| BUD-07, BUD-08 (once started) | BUD-07, BUD-08 once started, he corrects the day… | The expenses move with the day; undoing gives them back to the previous month |
| BUD-17, BUD-22 (inside a category) | BUD-17, BUD-22 a category shows what it has to pay this month… (`e2e/credit.spec.ts`) | Each instalment with its due date, apart from what he bought with a card this month |
| BUD-06 (the bar when loading) | BUD-06 before saving an expense he sees how he goes… · BUD-06, BUD-17 what goes with a card or in another month… | With this expense already in; it does not count what does not use this budget |
| | BUD-06, LOAD-07 what was not sent yet also counts… · BUD-06, LOAD-07 the numbers are the same as if the server already had it (`test/month.test.ts`) | Neither lost nor counted twice |
| BUD-05 (without connection) | BUD-05 without connection it shows the last month it knew | |
| The name of a month | The name and the length of a month (`test/month.test.ts`) | It is the one where most of its days are |
