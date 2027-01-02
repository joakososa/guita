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
