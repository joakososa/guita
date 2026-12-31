# Tests: loading (`docs/specs/loading.md`)

What is seen and touched (LOAD-01, LOAD-02, LOAD-06, LOAD-07 on the phone, LOAD-09) comes with the screens, row 7 of the
plan. Here, what the server guarantees, in `test/expenses.test.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| LOAD-03 (it keeps everything) | LOAD-03 it keeps all the data, the phrase and when it was loaded | Including one loaded an hour before, without connection |
| | refuses …, when saving and when changing *(19)* | Wrong data changes nothing |
| LOAD-04 (to complete) | LOAD-04 what the app did not understand is kept, and LOAD-05 leaves the list when it is completed | |
| | LOAD-04 the list and the rule of the phone agree in every combination of what may be missing | The query of the server and `missingOf` choose the same ones among 192 combinations |
| LOAD-05 (completing) | the first one of LOAD-04 | It leaves the list only when nothing is missing |
| LOAD-06 (undo) | LOAD-06 after undoing, the corrected phrase can be saved on the same expense | Undoing leaves nothing among the discarded ones if he saves it again |
| LOAD-07 (without connection) | LOAD-07 sending it again does not duplicate it, even if it changed in between | A late retry does not undo a correction made on another device |
| LOAD-08 (card and instalments) | LOAD-08 it keeps the card and the instalments; what is not with a card has neither | |
