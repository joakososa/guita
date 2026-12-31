# ADR-0022: Sub-categories and key words live in the table of categories

- Status: Accepted (2026-12-31)
- Date: 2026-12-31

## Context
CAT-07 (a category can have sub-categories, one level) and CAT-09 (his own key words in each one). In Joaquin's list almost
every category has some, and he budgets by sub-category because they move independently (2026-12-31).

An expense goes to a sub-category or straight to the category, what the app learns points to either of them, and names
cannot repeat among all of them (CAT-05).

## Decision
- A sub-category is a **row of `categories` with `parent_id`**. Expenses and what was learned keep pointing to one
  `category_id`, whichever it is, so nothing else changes.
- **One level:** the server refuses as a parent a sub-category, an archived one, or the two that always exist (CAT-06),
  and refuses putting inside another one a category that has its own.
- **The colour of a sub-category is the one of its category**, resolved when it is read. It cannot be changed apart.
- **Archiving a category archives its sub-categories** in the same transaction, with the same time in `archived_at`.
  Bringing it back brings back only those: the ones he had archived before stay archived.
- **The total of a category is computed** by adding its sub-categories (CAT-08), never stored (ADR-0018).
- **The key words are a JSON list in the category's row**, as he writes them. They are few, they are always read and
  changed with their category, and so they use its `version` (ADR-0005) and its record of changes (ADR-0006). The server
  refuses a word that another category already has.

## Consequences
- A key word is only in his database, never in the code, which has no list of words that go to a category.
- The uniqueness of key words is checked by the server and not by an index. Two changes at the same instant could repeat
  one; then the app asks for the category, as with any doubt.
- A second level would need another decision.
