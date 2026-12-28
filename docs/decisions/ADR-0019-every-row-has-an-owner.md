# ADR-0019: Every row has an owner

- Status: Accepted (2026-12-27, in the plan)
- Date: 2026-12-28

## Context
Joaquin is the only user today, and one more person may use the app later (delivery 6), each seeing only their own data.
Adding an owner to a database already in use means changing every table and every query at once.

## Decision
- Every table has an `owner` column from the first migration, filled by the server with the email of the Access session.
  It is never accepted from the client.
- Every query filters by it, and unique rules (a category's name, a learned word) are per owner.
- The Access policy and the allowed email do not change: today only Joaquin gets in (ADR-0004, Access gate).

## Consequences
- Letting a second person in is a change of configuration and of the login check, not of the data.
- A test checks that nobody reads or changes a row of another owner.
- The email is in the database, never in the repo.
