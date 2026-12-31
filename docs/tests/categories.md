# Tests: categories (`docs/specs/categories.md`)

In `test/lists.test.ts`, calling the API as a new person each time. What the table refuses by itself is in
`docs/tests/contracts.md`. What he sees on a phone, in `e2e/more.spec.ts` (Playwright), and the
proposed list, in `test/more.test.ts`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| CAT-01 (the first time) | CAT-01 the proposed ones are those that the common words know, each with its colour | A generic list, not his: a taxi goes to Transporte from the first day |
| | CAT-01 the first time he adjusts the proposed categories before starting (e2e) | He takes one out, renames another one and adds his own |
| | CAT-01 if the connection fails in the middle, touching again adds only the missing ones (e2e) | |
| | CAT-01, CAT-10 the first time he can paste his list instead (e2e) | He reviews it before starting, and nothing is saved until then |
| CAT-02 (one list for every payment method) | — | By design: a category has no payment method, neither in the table nor in the API |
| CAT-03 to CAT-05 (on the screen) | CAT-03, CAT-04, CAT-05 he adds a category, changes it, archives it and brings it back (e2e) | The change shows in its expenses; archived, it is not offered and its expenses keep it |
| CAT-05, CAT-06 (on the screen) | CAT-05, CAT-06 a repeated name is refused, and the two that always exist cannot be archived (e2e) | |
| CAT-03 (its colour) | CAT-03 a new one gets a colour that no other has, while there are any | |
| CAT-03 (add, rename, recolour) | CAT he adds one, and sending it again does not repeat it · CAT he changes its name · CAT-03 he changes its colour, and a colour that is not one is refused | A lost answer does not duplicate it, and changing one datum leaves the rest |
| CAT-04 (archive) | CAT he archives it and can bring it back | It stays in the list, marked, so its expenses keep it |
| CAT-05 (no repeated names) | CAT-05 the name of another one is refused… · CAT-05 its own name can be written in another way | "CAFE Y TE" is "Café y té", also if that one is archived, and it says which one has the name |
| CAT-06 (the two that always exist) | CAT-06 Deuda and Cargos de tarjeta exist from the first time · CAT-06 they cannot be archived, and nobody can add another one with their role | |
| ADR-0005 (optimistic concurrency) | ADR-0005 a change based on an old version is refused, and it says how it is now | |
| ADR-0019 (every row has an owner) | ADR-0019 the first request creates his user, and only one · nobody sees or changes what belongs to somebody else · the owner sent by the client is ignored… | Four requests at once create one user; another person's rows are never seen, changed nor reused |
| Wrong data | refuses … *(6)* · refuses a change with … *(4)* | Nothing is saved |
| CAT-07 (sub-categories) | CAT-07 one goes inside a category, with its colour… · repeating the creation of one does not repeat it · there is only one level · a category can go inside another one, and come out (`test/subcategories.test.ts`) | Neither inside a sub-category, an archived one, Deuda, somebody else's nor itself |
| | CAT-07 archiving a category archives its sub-categories, and bringing it back brings back those | The ones archived before stay archived |
| | CAT-05 a sub-category cannot have the name of any other one | |
| | CAT-07 each category comes with its sub-categories, and none is lost (`test/categories.test.ts`) | The order of every screen |
| CAT-07, CAT-09 (on the screen) | CAT-07, CAT-09 he adds a sub-category with a key word, and saying it takes the expense there (e2e) | He sees "Salidas › Citas", can choose the category itself, and a key word taken says by which one |
| CAT-08 (totals) | CAT-08 a category adds up its own expenses and those of its sub-categories (`test/categories.test.ts`) | Joaquin's example: $44.000 in Salidas |
| CAT-09 (his key words) | CAT-09 he writes them as he likes, and changes them · one that another category has is refused, and it says which · refuses key words that are … *(5)* (`test/subcategories.test.ts`) | "Pepi" and "PEPÍ" are the same word |
| CAT-10 (his list as text) | CAT-10 one category per line, with its sub-categories after the colon · with … it says what is wrong *(4)* (`test/categories.test.ts`) | A repeated name, one too long, no category or nothing: nothing is created |
| | CAT-07, CAT-10 a pasted list adds what is missing and moves what he had; archiving takes everything inside (e2e) | What he has and is not in the list stays as it is |
