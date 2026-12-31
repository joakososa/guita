# Spec: Downloading the data (`DWN`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0006 (Soft delete and audit log), ADR-0019 (A table of users, and every row has an owner)
- Tests: recorded in `docs/tests/download.md` (with the code)

Until the automatic backup exists (stage 6B of the migrations plan), this file is the copy that does not depend on
Cloudflare.

| Id | Requirement |
| --- | --- |
| DWN-01 | He downloads in one file everything the app keeps: expenses, to complete, discarded, categories, what was learned and the record of changes. It is enough to rebuild everything. |
| DWN-02 | Apart, he downloads the expenses in a sheet that opens in Excel. |
| DWN-03 | He sees when the last full download was. If more than a week passed, the app reminds him, until the automatic backup exists. |
