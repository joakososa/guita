# Tests: record of changes (`docs/specs/audit.md`)

In `test/audit.test.ts`, on expenses, categories and cards, with a real local D1.

| Requirement | Test | What it proves |
| --- | --- | --- |
| AUD-01 (one record per write) | AUD-01 each write leaves one record: whose, who made it, what, before and after | The history shows who changed what, from what to what, and when |
| | ADR-0006 every change is recorded with how it was and how it is (`test/expenses.test.ts`) | Discarding is recorded too |
| AUD-02 (refused writes leave none) | AUD-02 what is refused or changes nothing leaves no record | A retry, a taken id, an old version and wrong data |
| AUD-03 (together or not at all) | AUD-03 if the record cannot be saved, neither is the write | There is never a change without its record |
