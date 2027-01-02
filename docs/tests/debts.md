# Tests: debts (`docs/specs/debts.md`)

How much each person owes and where each payment counts, in `test/debts.test.ts`, on the pure rules of `web/rules/debts.js`
(ADR-0016, Money rules in one module shared by the phone and the server). What the phrase says is in
[`phrase.md`](phrase.md). What is saved and the screens come with their code.

| Requirement | Test | What it proves |
| --- | --- | --- |
| DEBT-01 (what he owes and what others owe him) | DEBT-01, DEBT-02 what is left goes down… · DEBT-01 what he borrows he owes… | Each loan appears on its side |
| DEBT-02 (partial payments) | DEBT-01, DEBT-02 what is left goes down with each partial payment | $30.000 − $10.000 = $20.000, and with the rest nothing is left |
| DEBT-03 (Deuda goes up and down) | DEBT-03 lending adds to Deuda and getting it back subtracts | The example of the spec |
| DEBT-04 (what he owes counts when he pays it) | DEBT-04 in the category of what it was · without a category, in Deuda; and one payment can cover both | Nothing counts until he pays; each part goes where it belongs |
| DEBT-06 (the oldest first) | DEBT-06 first to the oldest one · unless he marks one of them · pesos and dollars go apart… · what somebody gives back in excess, he owes · whatever is loaded, no cent is lost | The example of the spec, and 200 invented histories |
| DEBT-07 (somebody else's card) | DEBT-07 it goes down with each payment he marks · what repeats is owed once its statement closed… | $60.000, and $40.000 after the first one |
| DEBT-08 (what was owed before) | DEBT-08 it moves no money until it comes back | Deuda does not change until Juan gives it back |

What is saved, through the API (ADR-0025, People, the parts of an expense and debts), in `test/people.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| DEBT-01 | EXP-05, DEBT-01 naming somebody is enough to add them · the same person written in another way is the same one · two people cannot have the same name | "Nicolás" and "nicolas" are one person |
| DEBT-02 | DEBT-02 what somebody gives back is negative and pays what they owed | |
| DEBT-07 | CRED-12, DEBT-07 the owner of a card is one of them, and correcting the name corrects it everywhere | |
| ADR-0005, ADR-0006, ADR-0019 | a change on an old version is refused… · nobody sees or uses the people of somebody else | |

And in `test/owed.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| DEBT-01 | DEBT-01, DEBT-04 he records what he owes… · he corrects it, discards it and brings it back · DEBT-01 refuses… *(7)* | What is refused adds nobody |
| DEBT-02, DEBT-08 | what they owe him from before goes down when it comes back | $40.000 − $15.000 = $25.000 |
| DEBT-04 | Deuda as the category is the same as none, and only what he owes has one | |
| DEBT-05, DEBT-06 | a payment can choose its debt | The old one is left, and a debt of another person is refused |
| DEBT-07 | what he bought with the card of Ana is there too | $60.000, and $40.000 after the first payment |
| ADR-0005, ADR-0006, ADR-0007, ADR-0019 | repeated, out of date, and recorded · nobody sees or changes the debts of somebody else | |

Inside the month and the payments, through the API, in `test/debts-month.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| DEBT-04 | a payment of this month reaches what he owes from a previous one | It counts in the category of the debt, although it is from December |
| DEBT-05 | DEBT-04, DEBT-05 what he owes with a date is committed in its month… · without a date, or if it is owed to him… · DEBT-05, CRED-19 without a category it is committed in Deuda, and if it is late… | Committed until he pays it, and then spent; a partial payment leaves the rest |

**By hand:** the migration that turns the owner of each card into a person was run with SQLite on invented cards: two ways of
writing one name become one person, and each user keeps their own.

On a phone, in `e2e/debts.spec.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| DEBT-01, DEBT-02, DEBT-08 | he records what they owed him from before, and a part comes back | The month does not change until Juan gives it back; undoing leaves it as it was |
| DEBT-04, DEBT-05 | what he owes with a date is in Vence, and counts in its category when he pays it | Committed in Ropa, then a part is paid, then the rest |
| DEBT-01, DEBT-06 | he corrects a debt and a name, and pesos and dollars go apart | A name that is taken is refused; what he discards comes back |
| DEBT-07 | what he bought with Ana's card is there, and is paid in Vence | It has no "Le pagué", so that it is not paid twice |
| BUD-24, DEBT-05 | at Cobré he says that he had already paid what he owed | It counts in the month that ended, and the dollars with what they cost |
| DEBT-01, DEBT-02 | he lends with a phrase, and part of it comes back with another | He corrects the amount and the name first; somebody who is not in Debts only lowers Deuda |
| DEBT-04, DEBT-05 | he says what he owes with a phrase, and it goes to Deudas and to Vence | It is not an expense of today; paying him with a phrase counts in Ropa |
| DEBT-04 | undoing it takes it out of Deudas… (LOAD-06) · without connection it waits on the phone, without counting… (LOAD-07) · what was left to complete without its amount goes to Deudas… (LOAD-05) | It is saved once, and only there |

What was waiting to be completed passes to the debts with migration 0011, in `test/database.test.ts`: once, with one person
for each name, and the expense no longer counts.

What the phrase and his corrections say, in `test/draft.test.ts`:

| Requirement | Test | What it proves |
| --- | --- | --- |
| DEBT-01, DEBT-02, DEBT-04 | DEBT-01, DEBT-02, DEBT-04 *(4)* · LOAD-05, DEBT-02 what was saved without its amount… | All of it is with that person, and what he owed goes to its category |
| DEBT-04, DEBT-05 | what he owes is complete with its amount… · what he owes and was waiting says to whom, and if not, it asks · it goes to the debts, and its detail is only what it was · without its amount or the person, it waits… (the last two in `test/debts.test.ts`) | In dollars it needs no rate: he pays nothing now |
| DEBT-02 | what somebody who owes him nothing gives back is not a new debt | The loans from before Debts stay as they were |

What pays a debt teaches nothing (LRN-01), because its detail is a person: `test/expenses.test.ts`.
