# Tests: his cards (`docs/specs/cards.md`)

In `test/lists.test.ts`: the same tests as the categories, on the cards. The screen, in
`e2e/more.spec.ts` (Playwright).

| Requirement | Test | What it proves |
| --- | --- | --- |
| CARD-01 (the list of his cards) | CARD-01 he adds one, and sending it again does not repeat it · he changes its name · he archives it and can bring it back | An archived one stays in the list, marked, so its expenses keep it |
| | CARD-01 he adds a card and the app recognises it; archived, it does not (e2e) | |
| | the ones of repeated names, old versions, owner and wrong data | See `docs/tests/categories.md` |
