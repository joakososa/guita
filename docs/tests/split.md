# Tests: splitting an expense, and refunds (`docs/specs/split.md`)

Where each part counts, in `test/debts.test.ts`, on the pure rules of `web/rules/debts.js`, `web/rules/credit.js` and
`web/rules/month.js` (ADR-0016). How he says it is in [`phrase.md`](phrase.md), PHR-14. The phone counts each part
with the same rules, and the server sends the exact numbers.

| Requirement | Test | What it proves |
| --- | --- | --- |
| EXP-05 (the parts of a payment) | EXP-05 his part counts in its category, and the others in Deuda · if he owes that person something else, the dinner does not pay it · in dollars, the parts are worth the whole expense in pesos | $20.000 in Salidas and $40.000 in Deuda; no cent is lost |
| EXP-06 (a refund) | EXP-06 it lowers the expense in its category · to the card, it goes down in the statement it enters | |
| EXP-07 (with a card) | EXP-07 with a card, they owe it from the first day and it counts when he pays the statement | The statement still has one purchase |

What is saved, through the API, in `test/people.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| EXP-05 | EXP-05, DEBT-01 naming somebody… · an expense without parts is all his, and he can add, change or take them out · EXP-05 refuses… *(10)* · the parts cannot be left above an amount he corrects… | The parts are never more than the whole, and an expense that is refused adds nobody |

Inside the month, through the API, in `test/debts-month.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| EXP-05 | EXP-05 a split dinner counts his part in its category and the others in Deuda | And Deuda goes down when one of them gives it back |
| EXP-07 | EXP-07 a split dinner with a card counts when he pays the statement, and it is still one purchase | |

What is about to be saved, in `test/draft.test.ts`, and the days, in `test/reading.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| EXP-05, PHR-14 | PHR-14, LOAD-02 if he corrects the amount, the equal parts follow it… · EXP-05 the parts he entered win over the phrase… | |
| EXP-05 | EXP-05 what others owe him of an expense goes to Deuda, and the day still has all that went out | In Días, only his part has the colour of its category |

On a phone, in `e2e/debts.spec.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| EXP-05, PHR-14 | he loads a dinner that is split, and each one appears in Te deben | He sees and corrects the parts before saving; they cannot be more than the whole |
| EXP-05, MOV-01 | he splits an expense that was already saved | And takes the part out again |
