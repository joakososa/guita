# Tests: savings goals (`docs/specs/goals.md`)

How much he saved and how long it takes, in `test/goals.test.ts`, on the pure rules of `web/rules/goals.js` (ADR-0016). What
is saved and the screens come with their code.

| Requirement | Test | What it proves |
| --- | --- | --- |
| GOAL-01, GOAL-04 | GOAL-01, GOAL-04 with … set aside on top of the $300.000 he had… *(4)* | The table of the spec |
| GOAL-02 (buying with it) | GOAL-02 what he buys with it lowers what he saved, and not his average | $500.000 − $300.000 = $200.000 |
| GOAL-05 (how long it takes) | GOAL-05 at $100.000 a month, $600.000 take 6 months · the months before he started… · without having set anything aside there is no answer… | The average counts the months he put nothing in, since the first time he did |
