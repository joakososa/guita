# Tests: changing expenses (`docs/specs/expenses.md`)

The server, in `test/expenses.test.ts`; the phone, in `test/draft.test.ts` and in the browser tests of `e2e/`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| MOV-01 (change any datum) | MOV-01 he changes any datum, of any month, and the rest stays | Changing the date moves it to its month |
| | MOV-01, MOV-02 from Días he changes an expense of any month, discards it, and goes back there (`e2e/days.spec.ts`) | |
| MOV-02 (discard and restore) | MOV-02 a discarded one goes to its list and comes back just as it was | |
| | MOV-02 he discards an expense and can undo it (`e2e/load.spec.ts`) | |
| | MOV-02 he restores a discarded expense from Descartados, just as it was (`e2e/days.spec.ts`) | It is again in its day |
| MOV-03 (nothing is deleted) | MOV-03 there is no way to delete one | |
| MOV-04 (changed somewhere else) | MOV-04 it is not overwritten if it changed somewhere else | It shows how it is now, and nothing is learned from the refused change |
| | PWA-06, MOV-04 refuses to overwrite an expense changed elsewhere and shows the current one (`e2e/pwa.spec.ts`) | Two phones at once |
| ADR-0006 (record of changes) | ADR-0006 every change is recorded with how it was and how it is | |
| ADR-0019 (every row has an owner) | ADR-0019 nobody sees, changes or uses what belongs to somebody else | Neither their expenses, nor their categories, nor their cards |
