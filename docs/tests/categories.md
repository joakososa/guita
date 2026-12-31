# Tests: categories (`docs/specs/categories.md`)

In `test/lists.test.ts`, calling the API as a new person each time. What the table refuses by itself is in
`docs/tests/contracts.md`. CAT-01 (the list proposed the first time) and what is seen on the screen come with row 7 of the
plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| CAT-03 (add, rename, recolour) | CAT he adds one, and sending it again does not repeat it · CAT he changes its name · CAT-03 he changes its colour, and a colour that is not one is refused | A lost answer does not duplicate it, and changing one datum leaves the rest |
| CAT-04 (archive) | CAT he archives it and can bring it back | It stays in the list, marked, so its expenses keep it |
| CAT-05 (no repeated names) | CAT-05 the name of another one is refused… · CAT-05 its own name can be written in another way | "CAFE Y TE" is "Café y té", also if that one is archived, and it says which one has the name |
| CAT-06 (the two that always exist) | CAT-06 Deuda and Cargos de tarjeta exist from the first time · CAT-06 they cannot be archived, and nobody can add another one with their role | |
| ADR-0005 (optimistic concurrency) | ADR-0005 a change based on an old version is refused, and it says how it is now | |
| ADR-0019 (every row has an owner) | ADR-0019 the first request creates his user, and only one · nobody sees or changes what belongs to somebody else · the owner sent by the client is ignored… | Four requests at once create one user; another person's rows are never seen, changed nor reused |
| Wrong data | refuses … *(6)* · refuses a change with … *(4)* | Nothing is saved |
