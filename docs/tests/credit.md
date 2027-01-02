# Tests: cards, instalments and due dates (`docs/specs/credit.md`)

When each payment is due and in which month it counts, in `test/credit.test.ts`, on the pure rules of
`web/rules/credit.js` (ADR-0016). What is saved, through the API, and the screens are in the other tables.

| Requirement | Test | What it proves |
| --- | --- | --- |
| CRED-01 (a card purchase counts in the month it is paid) | CRED-01, CRED-04 the example of the spec… | The table of the spec, payment by payment; each purchase keeps its category |
| CRED-02 (closing and due day of each card) | CRED-02, CRED-09 a purchase of… closes on… and is due on… | Also from one year to the next |
| | CRED-02 a card can be due in the same month it closes… | A day 31 in February |
| | CRED-02 when he edits the dates… | The previous statements keep their dates |
| CRED-03 (recurring expenses) | CRED-03 it repeats every month until he stops it… · a new amount holds from its month on · without a day it has no date · without a date it counts once… | |
| CRED-04 (dollars have their own date) | CRED-01, CRED-04 the example… · CRED-04 without a day for the dollars… | |
| CRED-06 (the statement), only its taxes and charges | CRED-06 the taxes and charges he copies… | |
| CRED-08 (a payment counts in the month he makes it) | CRED-08 the day he paid it, or the due day until then | |
| CRED-09 (the closing day still goes in) | with CRED-02 | |
| CRED-11 (a card without dates) | CRED-11 a card without dates has no payments · CRED-11 the first dates also hold… | |
| CRED-13 (the cents left go in the first instalment) | CRED-13 the cents left… · CRED-13 whatever the amount… | 300 invented purchases: the sum is always the total |
| CRED-14 (instalments from before Guita) | CRED-14 … start in the statement he said… | |
| CRED-15 (dollars paid together) | CRED-04, CRED-15 when he says what the dollars cost… · CRED-15 whatever they cost… | The example of the spec; no cent is lost |
| CRED-17 (the amount of that month only) | CRED-17 the amount he corrects when paying… | |
| CRED-19 (a late payment) | CRED-19 what was not paid goes to the new month by itself | |
| CRED-05 (the next months) | CRED-05 how much is due in each one… · CRED-05 if he should have been paid already… | Also when a month is shorter than his payday |
| CRED-07, CRED-18 (his rules) | CRED-07, CRED-18 the fridge of the spec… · CRED-18 a purchase in one payment… · CRED-07 a small one warns… · CRED-18 an empty rule… · CRED-07 when he edits a purchase… · CRED-11 without the dates… | The numbers of the warning of the spec |
| What each month counts | CRED-01, BUD-22 what is due in the month… · CRED-19 what was left unpaid… · whatever he pays and when… | Many invented payments: each one is in one month and only one |

What is saved (`test/cards.test.ts` and, from CRED-03 on, `test/recurring.test.ts`):

| Requirement | Test | What it proves |
| --- | --- | --- |
| CRED-02 (closing and due day of each card) | CRED-02 changing them from a month on… · a new card can be added with its dates… · refuses… | A change adds a row and the previous ones stay; one before the last change is refused |
| CRED-04 (the day of the dollars) | CRED-04 the day of the dollars is optional | It cannot be after the pesos are due |
| CRED-11 (a card without dates) | CRED-11 a card starts without dates, and he sets them later | |
| CRED-12 (a card of somebody else) | CRED-12 he says whose card it is, and can take it back · refuses… as a person | |
| CARD-01, ADR-0005, ADR-0006, ADR-0019 | the rest of its changes keep the dates · dates based on an old version… · the record of changes… · nobody sets the dates of somebody else's card | |
| CRED-03 (recurring expenses) | CRED-03 a new amount holds from its month on… · he stops it, and can bring it back · he changes its name, its category or its day… · refuses… | The previous months keep their amount |
| CRED-04 (one on a card is due with the statement) | CRED-04 one on a card has no day of its own… | |
| CRED-14 (instalments from before Guita) | CRED-14 it keeps the first statement he said… · without a card it has none… · it is not an expense of the day he loads it | |
| CRED-16 (he creates them) | CRED-03, CRED-16 he adds one from the account and one on a card | |
| ADR-0005, ADR-0006, ADR-0007, ADR-0019 | sending it again… · a change based on an old version… · every change is recorded · nobody sees or changes… | |

What he pays, the charges and his rules, through the API (`test/payments.test.ts`):

| Requirement | Test | What it proves |
| --- | --- | --- |
| VIEW-05 (what is due, by date), CRED-01 | VIEW-05, CRED-01 his purchases, instalments and what repeats… | What repeats goes a year ahead |
| CRED-04 (dollars), CRED-15 (dollars paid together) | CRED-04, CRED-15 the dollars are another payment… · CRED-04 what repeats in dollars uses the last rate… | What they cost is shared out; the pesos are still to pay |
| CRED-06 (the statement), only its taxes and charges | CRED-06 he copies the taxes and charges… · CRED-06 the taxes and charges go to Cargos de tarjeta | They can be changed and taken out, and every change is recorded |
| CRED-07, CRED-18 (his rules) | CRED-07, CRED-18 they start empty… · CRED-18 refuses… | |
| CRED-08 (a payment counts in the month he makes it) | CRED-08 he marks one as paid, corrects the day, undoes it… · CRED-08 refuses a mark with… | Only what he really has to pay can be marked |
| CRED-17 (the amount of that month only) | CRED-17 the amount he corrects is only of that month | |
| CRED-19 (a late payment) | CRED-19 what he did not pay in January goes to February… | It leaves January, so it is counted once |
| ADR-0005, ADR-0007, ADR-0019 | an old version is refused, also the first time · sending a mark again… · nobody sees, marks or undoes… | |

On the screen (`e2e/credit.spec.ts`, each test with somebody new):

| Requirement | Test | What it proves |
| --- | --- | --- |
| CRED-02, CRED-11, CRED-12 (his cards) | CRED-02, CRED-11, CRED-12 he says when a card closes… | The one without dates asks for them; changing the closing day keeps the previous statements |
| CRED-04 (the day of the dollars) | CRED-04 the dollars cannot be due after the pesos… | It says why, and it is optional |
| CRED-07, CRED-18 (his rules) | CRED-07, CRED-18 he sets his rules, and sees which months go over his limit | They are kept, and an empty one is no rule |
| CRED-07, CRED-11, CRED-18 (before saving) | CRED-07, CRED-18, BUD-06 before saving a card purchase… | The warning of the spec with its numbers, when it is due, and what is missing if the card has no dates; it never stops him |
| CRED-03, CRED-16 (recurring expenses) | CRED-03, CRED-16 he adds a recurring expense, changes its amount… · CRED-03 he stops a recurring expense… | This month keeps its amount; he says which is the last one, and it can be undone and brought back |
| CRED-16 ("Se repite cada mes") | CRED-16 he marks an expense as recurring when he loads it… | It starts the next month, and undoing takes both out |
| CRED-14 (instalments from before Guita) | CRED-14 he loads once the instalments… | One in each of the next months |
| CRED-08, CRED-17 (marking a payment) | VIEW-05, VIEW-09, CRED-08, CRED-17 Vence shows what is due by date… | Today's date is already there; the amount he corrects reaches Mes, and undoing it leaves it as it was |
| CRED-05 (the next months), CRED-06 (the statement), CRED-04 (dollars), CRED-12 (a card of somebody else) | CRED-04, CRED-05, CRED-06, CRED-12 the statement of a card… | The charges he copies add to its total; the dollars are paid apart, with what they cost |
| CRED-14, CRED-16 (what somebody else gives him back) | CRED-14, CRED-16 what he pays for somebody else can go to Deuda… (`e2e/credit.spec.ts`) | The instalments count in Deuda; the charges of a card are not a choice |
