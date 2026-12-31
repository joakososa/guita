# Tests: loading (`docs/specs/loading.md`)

Three files: what is about to be saved, in `test/draft.test.ts`; what the server guarantees, in `test/expenses.test.ts`;
and the screen on a phone, in `e2e/load.spec.ts` (Playwright).

| Requirement | Test | What it proves |
| --- | --- | --- |
| LOAD-01 (each datum apart) | LOAD-01, LOAD-03 a phrase shows each datum apart, and is saved with everything (e2e) | Also LOAD-09: it is among today's |
| LOAD-02 (he corrects) | LOAD-02 he corrects a datum, and editing the phrase keeps it except the amount · one tap changes the currency, and 20 becomes 20 dollars (e2e) | Joaquin's example |
| | LOAD-02 his corrections win over the phrase… · the currency of … *(5)* · what he types as an amount … is taken literally *(7)* (draft) | |
| LOAD-03 (it keeps everything) | LOAD-03 it keeps all the data, the phrase and when it was loaded | Including one loaded an hour before, without connection |
| | refuses …, when saving and when changing *(19)* | Wrong data changes nothing |
| LOAD-04 (to complete) | LOAD-04 what the app did not understand is kept, and LOAD-05 leaves the list when it is completed | |
| | LOAD-04 the list and the rule of the phone agree in every combination of what may be missing | The query of the server and `missingOf` choose the same ones among 192 combinations |
| LOAD-05 (completing) | the first one of LOAD-04 | It leaves the list only when nothing is missing |
| | LOAD-04, LOAD-05 what is missing something is saved to complete, and leaves the list when completed (e2e) | |
| LOAD-06 (undo) | LOAD-06 he undoes it, and the corrected phrase is saved once · undoing one that did not leave the phone sends nothing (e2e) | |
| | LOAD-06 after undoing, the corrected phrase can be saved on the same expense | Undoing leaves nothing among the discarded ones if he saves it again |
| LOAD-07 (without connection) | LOAD-07 sending it again does not duplicate it, even if it changed in between | A late retry does not undo a correction made on another device |
| | LOAD-07 an answer that is lost does not duplicate it, and what he changed meanwhile also arrives (e2e) | The server saved it and the phone did not know |
| | PWA-05, LOAD-07 keeps expenses loaded offline and sends them when back online (`e2e/pwa.spec.ts`) | Also after closing and opening the app without connection |
| LOAD-08 (card and instalments) | LOAD-08 it keeps the card and the instalments; what is not with a card has neither | |
| Safety | what he types is never run as part of the page (e2e) | A detail with HTML is only text |

**By hand:** dictating with the keyboard's microphone on his phone (row 9 of the plan).
