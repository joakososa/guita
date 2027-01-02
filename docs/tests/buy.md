# Tests: "¿Lo compro?" (`docs/specs/buy.md`)

The answer and its reasons, in `test/buy.test.ts`, on the pure rules of `web/rules/buy.js` (ADR-0016). The
screen, in `e2e/buy.spec.ts`. BUY-04 comes with the savings goals.

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUY-01 (the three answers) | BUY-01 Dale… · No te conviene… · Pensalo: it is enough, but he would be going faster than the month · Pensalo: what he went over in other categories would come out of his savings · in a category he did not estimate there is nothing left | Each answer has its reason, and the rules are the same ones as when he loads a purchase |
| BUY-02 (each month he would pay) | BUY-02 the example of the spec… · from the account it is this month… · a sub-category with its own estimate is the one that counts… | February is $10.000 short, with the budget of January |
| BUY-05 (without a month) | BUY-05 without a month it only looks at his card rules | |

On a phone, in `e2e/buy.spec.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUY-01, BUY-02, BUY-03 | he asks before buying, and the answer changes as he writes | The three answers with their numbers, also in dollars, and nothing is saved |
| BUY-02, BUY-03, CRED-18 | with a card it looks at the month of each instalment | It says which budget it used, and what he wrote is still there when he comes back |
| BUY-05 | without a month it only looks at his card rules, and says so | And without the dates of the card it does not answer |
