# Spec: Correcting and discarding an expense (`MOV`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0005 (Optimistic concurrency with an integer `version`), ADR-0006 (Soft delete and audit log),
  ADR-0019 (A table of users, and every row has an owner)
- Tests: recorded in `docs/tests/expenses.md` (with the code)

What he can do with an expense already saved.

| Id | Requirement |
| --- | --- |
| MOV-01 | He can change any datum of a saved expense, of any month. |
| MOV-02 | A discarded expense stops counting and goes to **Descartados**, from where he can restore it just as it was. |
| MOV-03 | Nothing is deleted for good from the app. |
| MOV-04 | If an expense changed somewhere else while he was editing it, it is not overwritten: the app shows how it is now. |
