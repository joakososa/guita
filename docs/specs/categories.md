# Spec: Categories (`CAT`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0019 (A table of users, and every row has an owner)
- Tests: recorded in `docs/tests/categories.md` (with the code)

One list for everything he spends, whatever he pays with.

| Id | Requirement |
| --- | --- |
| CAT-01 | The first time, the app proposes a list of categories and he adjusts it before starting. His real list stays only in the app, never in the repo. |
| CAT-02 | There is one list for all the payment methods. |
| CAT-03 | He can add a category and change its name or its colour. The change shows in all its expenses. |
| CAT-04 | He can archive one he no longer uses: it does not appear when loading, and its expenses keep it. |
| CAT-05 | Two cannot have the same name, even with different capitals or accents. |
| CAT-06 | "Deuda" and "Cargos de tarjeta" always exist and cannot be archived. |
