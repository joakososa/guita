# ADR-0019: A table of users, and every row has an owner

- Status: Accepted (2026-12-30; the owner column on 2026-12-27, in the plan)
- Date: 2026-12-28

## Context
Joaquin is the only user today, and one more person may use the app later (delivery 6), each seeing only their own data.
Adding an owner to a database already in use means changing every table and every query at once. The first draft used the
email of the login as the owner; Joaquin asked for a table of users with an id and an email (2026-12-30): with the email in
every row, changing it would mean rewriting the whole database.

## Decision
- A `users` table holds an id (UUID), the email of the Access login (unique) and when it was created. **The email is only
  there.**
- Every other table has a `user_id` column from the first migration, a foreign key to `users`.
- The server finds the user by the email of the verified Access session and fills `user_id` itself. It is never accepted
  from the client.
- The first time an allowed email gets in, its user is created. Who is allowed is still decided by Access and by the
  Worker's own check, not by this table (ADR-0004, Access gate and JWT re-check).
- Every query filters by `user_id`, and unique rules (a category's name, a learned word) are per user.

## Consequences
- Letting a second person in is a change of configuration and of the login check, not of the data.
- If somebody's email changes, one row changes.
- A test checks that nobody reads or changes a row of another user.
- The emails are in the database, never in the repo.
