# Tests: downloading his data (`docs/specs/download.md`)

In `test/reading.test.ts`. The reminder of DWN-03 and the buttons come with row 7 of the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| DWN-01 (everything in one file) | DWN-01 the file is enough to rebuild everything | It downloads, empties the tables, loads the file and compares row by row |
| DWN-02 (a sheet for Excel) | DWN-02 the sheet has every expense that counts, as Excel reads it in Spanish · DWN-02 a text that looks like a formula is never run by Excel | Accents, semicolons, decimal commas and quotes |
| DWN-03 (when the last one was) | DWN-03 it says when the last full download was | The sheet does not count as a full download |
| ADR-0019 (every row has an owner) | ADR-0019 the downloads have nothing of anybody else | |

**By hand:** open the sheet in Joaquin's Excel once (row 9) and check that the columns and the amounts are right: which
separator Excel expects depends on the language of his Windows.
