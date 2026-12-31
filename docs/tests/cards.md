# Tests: his cards (`docs/specs/cards.md`)

In `test/lists.test.ts`: the same tests as the categories, on the cards. The screen comes with row 7 of the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| CARD-01 (the list of his cards) | CARD-01 he adds one, and sending it again does not repeat it · he changes its name · he archives it and can bring it back | An archived one stays in the list, marked, so its expenses keep it |
| | the ones of repeated names, old versions, owner and wrong data | See `docs/tests/categories.md` |
