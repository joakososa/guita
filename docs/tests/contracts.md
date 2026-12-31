# Tests: contracts (`docs/contracts/`)

Contract tests (ADR-0014): the code must comply with the contracts. They are not tied to spec requirements; the
spec tests are in the other files of this folder.

| Contract | File | Test | What it proves |
| --- | --- | --- | --- |
| `openapi.yaml` | `test/contract-api.test.ts` | GET /api/me: 200, 401, 403 and 500 match the contract | Each answer of `/api/me` has a documented status, the `no-store` header and a body that matches its schema |
| `openapi.yaml` | `test/contract-api.test.ts` | /api/categories and /api/cards: every answer matches the contract | Listing, adding and changing: right, repeated, wrong, out of date, unknown and refused |
| `openapi.yaml` | `test/contract-api.test.ts` | /api/expenses: every answer matches the contract | Saving, listing and changing: right, repeated, wrong, out of date, unknown and refused |
| `openapi.yaml` | `test/contract-api.test.ts` | /api/budgets: every answer matches the contract | Creating, listing, reading, changing, estimating and adding incomes: right, repeated, wrong, out of date, unknown and refused |
| `openapi.yaml` | `test/contract-api.test.ts` | /api/recurring: every answer matches the contract | Adding, listing and changing: right, repeated, wrong, out of date, unknown and refused |
| `openapi.yaml` | `test/contract-api.test.ts` | /api/payments, the charges and /api/card-rules: every answer matches the contract | The same, with a payment made, its charges and his rules |
| `openapi.yaml` | `test/contract-api.test.ts` | months, what was learned and downloads: every answer matches the contract | Same for the totals of a month, what was learned and the two downloads |
| `openapi.yaml` | `test/contract-api.test.ts` | /api/dollar: every answer matches the contract | With a rate, without one and refused |
| `openapi.yaml` | `test/contract-api.test.ts` | an unknown /api route: 404 and 401 match the contract | Unknown routes answer as documented |
| `openapi.yaml` | `test/contract-api.test.ts` | every documented answer is exercised by a scenario above | The contract documents nothing that the tests do not check |
| `database.odcs.yaml` | `test/contract-db.test.ts` | the contract is valid ODCS v3.2.0 | The file validates against the official ODCS JSON Schema (`test/schemas/`) |
| `database.odcs.yaml` | `test/contract-db.test.ts` | the migrations create exactly the tables of the contract | No table is missing from either side |
| `database.odcs.yaml` | `test/contract-db.test.ts` | `<table>`: columns, types, required, primary key and defaults match the contract | For each table, the real columns equal the contract's, in order, with the same type, nullability, key and default |
| `database.odcs.yaml` | `test/contract-db.test.ts` | `<table>`: indexes match the contract | The created indexes, their columns and whether they are unique equal the contract's |
| `database.odcs.yaml` | `test/contract-db.test.ts` | `<table>`: references to other tables match the contract | Each reference of the contract is a foreign key of the table, and there are no others |
| `database.odcs.yaml` | `test/contract-db.test.ts` | `<table>`: the database itself refuses any value out of the contract's lists | Each column with a list of values has a CHECK with exactly that list |
| `database.odcs.yaml` | `test/contract-db.test.ts` | audit_log.actor accepts only the contract's values | The CHECK constraint allows exactly the contract's `enum` |

The rules the tables of `guita` keep by themselves, whatever the code does, are in `test/database.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| LOAD-04 (what is missing goes to complete) | LOAD-04 an expense with nothing but its phrase and day can be kept | A phrase the app did not understand is never lost |
| LOAD-08 (card and instalments) | LOAD-08 a card only goes with a card payment, and there is at least one instalment | A cash expense cannot carry a card, nor 0 instalments |
| CAT-05 (no repeated names) | CAT-05 one person cannot have two categories with the same name, and two people can | The rule is per person |
| CAT-06 (Deuda and Cargos de tarjeta always exist) | CAT-06 Deuda is only one and cannot be archived | Neither a second one nor archiving it is accepted |
| USD-01 (dollars keep their rate) | USD-01 an expense in pesos has no dollar rate | A rate only goes with dollars |
| ADR-0019 (every row has an owner) | ADR-0019 no row belongs to somebody who does not exist · there is one user per email | |
| BUD-03, BUD-07 (months) | BUD-03, BUD-07 there is one draft at most, and one month per day… | The undone ones do not count, and the rule is per person |
| BUD-05 (the original plan) | BUD-05 a category has one original plan in a month… | |
| ADR-0021 (what the app learns) | ADR-0021 the same word is learned in one row | What is learned does not pile up |

Checked by hand once in the template (2026-12-13), to see that the tests fail for the right reason: adding a required
field, documenting a status nobody returns, changing a default and swapping the columns of an index each made the
matching test fail.
