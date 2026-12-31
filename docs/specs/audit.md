# Spec: Record of changes (`AUD`)

- Status: Approved by Joaquin (2026-12-31). The three requirements come from the template's notes spec; only "note" became "row"
- Decisions: ADR-0006 (Soft delete and audit log), ADR-0019 (A table of users, and every row has an owner)
- Contracts: `audit_log` in `docs/contracts/database.odcs.yaml`
- Tests: `test/audit.test.ts`, recorded in `docs/tests/audit.md`

| Id | Requirement |
| --- | --- |
| AUD-01 | Every successful write (create, update, discard) leaves exactly one record with whose it is, who made it (the app: `pwa`), the operation, which row, and the whole row before (nothing on create) and after. |
| AUD-02 | A write that is refused or changes nothing (invalid input, old version, repeated creation) leaves no record. |
| AUD-03 | A write and its record are saved together or not at all: if the record cannot be saved, the write is undone. |
