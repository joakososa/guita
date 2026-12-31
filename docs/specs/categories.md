# Spec: Categories (`CAT`)

- Status: Approved by Joaquin (2026-12-28; CAT-07 to CAT-10 on 2026-12-31), delivery 1
- Decisions: ADR-0019 (A table of users, and every row has an owner), ADR-0022 (Sub-categories and key words live
  in the table of categories)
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
| CAT-07 | A category can have sub-categories, only one level, with its same colour. An expense goes to the sub-category or straight to the category. Example: "14 mil pollo con papas, amigos" goes to Salidas › Amigos. Archiving a category archives its sub-categories. |
| CAT-08 | A category adds up its own expenses and those of its sub-categories. Example: $14.000 in Amigos and $30.000 in Citas are $44.000 in Salidas. |
| CAT-09 | In each category or sub-category he writes his own key words, from the app; they are only in his database. Example, with an invented nickname: with "Pepi" in Citas, "30 mil cena con Pepi" goes to Citas. |
| CAT-10 | He can paste his list as text, one category per line ("Salidas: Citas, Amigos, Familia"), and the app creates everything. |
