# Tests: what the app learns (`docs/specs/learning.md`)

How a phrase uses what was learned is in `docs/tests/phrase.md` (PHR-09). Here, how it is learned, in
`test/expenses.test.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| LRN-01 (it remembers the category) | LRN-01 from the detail and its words, without the linking ones · LRN-01 nothing is learned from a debt nor from what has no category | A loan to somebody does not send their name to Deuda |
| LRN-02 (words in two categories) | LRN-02 a word in two categories is no longer used alone, and it stays that way | Joaquin's example: "pollo" becomes ambiguous and "pollo con papas" stays in Amigos |
| LRN-03 (the last one counts) | LRN-03 correcting the category of an expense… · LRN-03 also if he undid it and loaded it again with the right one | Correcting a mistake does not leave its words ambiguous |
| ADR-0021 (one row per text) | ADR-0021 loading the same again adds no rows, and changing something else teaches nothing | |
| ADR-0019 (every row has an owner) | ADR-0019 each person teaches only their own app | |
