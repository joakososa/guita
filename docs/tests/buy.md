# Tests: "¿Lo compro?" (`docs/specs/buy.md`)

The answer and its reasons, in `test/buy.test.ts`, on the pure rules of `web/rules/buy.js` (ADR-0016). The screen, with BUY-03
and BUY-04, comes with its code.

| Requirement | Test | What it proves |
| --- | --- | --- |
| BUY-01 (the three answers) | BUY-01 Dale… · No te conviene… · Pensalo: it is enough, but he would be going faster than the month · Pensalo: what he went over in other categories would come out of his savings · in a category he did not estimate there is nothing left | Each answer has its reason, and the rules are the same ones as when he loads a purchase |
| BUY-02 (each month he would pay) | BUY-02 the example of the spec… · from the account it is this month… · a sub-category with its own estimate is the one that counts… | February is $10.000 short, with the budget of January |
| BUY-05 (without a month) | BUY-05 without a month it only looks at his card rules | |
