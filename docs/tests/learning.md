# Tests: what the app learns (`docs/specs/learning.md`)

How a phrase uses what was learned is in `docs/tests/phrase.md` (PHR-09). Here, how it is learned, in
`test/expenses.test.ts`; seeing it and forgetting it, in `test/reading.test.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| LRN-01 (it remembers the category) | LRN-01 from the detail and its words, without the linking ones · LRN-01 nothing is learned from a debt nor from what has no category | A loan to somebody does not send their name to Deuda |
| | LRN-01 the second time, the category is learned (`e2e/load.spec.ts`) | It says "aprendida" |
| LRN-02 (words in two categories) | LRN-02 a word in two categories is no longer used alone, and it stays that way | Joaquin's example: "pollo" becomes ambiguous and "pollo con papas" stays in Amigos |
| LRN-03 (the last one counts) | LRN-03 correcting the category of an expense… · LRN-03 also if he undid it and loaded it again with the right one | Correcting a mistake does not leave its words ambiguous |
| LRN-04 (see and forget) | LRN-04 he sees everything learned and makes the app forget one thing · LRN-04 what was forgotten can be learned again, and is no longer ambiguous | |
| | LRN-04 he finds something learned and makes the app forget it (`e2e/more.spec.ts`) | The next time the app asks |
| ADR-0021 (the phone's copy) | ADR-0021 the phone asks only for what changed since the last time | The forgotten ones arrive marked |
| ADR-0021 (one row per text) | ADR-0021 loading the same again adds no rows, and changing something else teaches nothing | |
| ADR-0019 (every row has an owner) | ADR-0019 each person teaches only their own app · nobody sees or makes the app forget what somebody else taught it | |
