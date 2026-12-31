# Tests: downloading his data (`docs/specs/download.md`)

In `test/reading.test.ts`. The buttons and the reminder, in `e2e/more.spec.ts` (Playwright) and `test/more.test.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| DWN-01 (everything in one file) | DWN-01 the file is enough to rebuild everything | It downloads, empties the tables, loads the file and compares row by row |
| DWN-02 (a sheet for Excel) | DWN-02 the sheet has every expense that counts, as Excel reads it in Spanish · DWN-02 a text that looks like a formula is never run by Excel | Accents, semicolons, decimal commas and quotes |
| DWN-03 (when the last one was) | DWN-03 it says when the last full download was | The sheet does not count as a full download |
| DWN-01 to DWN-03 (on the screen) | DWN-01, DWN-02, DWN-03 he downloads everything and the sheet, and sees when it was (e2e) | Both files have the expense he has just loaded |
| DWN-03 (the reminder) | DWN-03 it reminds him when more than a week passed since the last full download · DWN-03 if he never downloaded, the week counts from when he began to use the app | |
| | DWN-03 after more than a week without a copy, Cargar reminds him (e2e) | From there he can download it, and the reminder goes |
| DWN-02 (sub-categories) | DWN-02 the sheet says the category and the sub-category (`test/subcategories.test.ts`) | Each one in its column |
| ADR-0019 (every row has an owner) | ADR-0019 the downloads have nothing of anybody else | |

**By hand:** open the sheet in Joaquin's Excel once (row 9) and check that the columns and the amounts are right: which
separator Excel expects depends on the language of his Windows.
