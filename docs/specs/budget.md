# Spec: The month and its budget (`BUD`)

- Status: Approved by Joaquin (2026-12-31), delivery 2
- Decisions: ADR-0016 (Money rules in one module shared by the phone and the server), ADR-0018 (Totals and instalments are
  computed; dated values hold from a month on), ADR-0022 (Sub-categories and key words live in the table of categories)
- Tests: recorded in `docs/tests/budget.md` (with the code)

He builds the budget when he gets paid and looks at it while he spends. He budgets by sub-category, because they move
independently. All the amounts here are invented.

**Example.** He is paid $1.000.000 on January 4 and builds January:

| | December: estimated / spent | January: suggested | January: what he sets |
| --- | --- | --- | --- |
| Salidas | $90.000 / $104.000 | $104.000 | **$100.000** |
| › Citas | $50.000 / $64.000 | $64.000 | $60.000 |
| › Amigos | $40.000 / $40.000 | $40.000 | $40.000 |
| Súper | $200.000 / $230.000 | $230.000 | $240.000 |

With $150.000 of cards and $200.000 of savings, $1.000.000 − $150.000 − $200.000 − $340.000 = **$310.000** are left to share out.

## Starting the month

| Id | Requirement |
| --- | --- |
| BUD-01 | The month starts when he marks "Cobré" and says how much. The amount of the previous month is already there and he can change it. |
| BUD-07 | The start date is that day, and he can correct it. An expense counts in the month its date falls in. Example: he marks "Cobré" on January 6 but was paid on the 4th; he corrects the date and the expenses of the 4th and the 5th move to January. |
| BUD-08 | The month stays open until the next "Cobré". If he marked it by mistake, he can undo it. |
| BUD-09 | Before the first "Cobré" there is no budget, and the expenses are seen by calendar month. |

## Building the budget

| Id | Requirement |
| --- | --- |
| BUD-02 | A proposed budget appears. Each sub-category shows what was estimated and what was spent the previous month, and a suggested amount he can edit. |
| BUD-10 | The suggested amount is what he spent the previous month. If he spent nothing, what he had estimated. |
| BUD-11 | A category shows the sum of its sub-categories. A category without sub-categories has its own estimate. |
| BUD-12 | An expense that goes straight to a category that has sub-categories is seen in a line apart, "Salidas, sin detallar", which can have an estimate too. |
| BUD-03 | While he builds it, he sees how much is left to share out, with the estimates, the cards and the savings already subtracted. |
| BUD-14 | Until delivery 4, the savings of the month are a single amount. From then on they are shared out by goal. |

## During the month

| Id | Requirement |
| --- | --- |
| BUD-04 | He can adjust or add an estimate, with an optional reason, only for this month or from now on. With "from now on", the next month the app suggests that amount instead of what was spent. Example: he raises Súper to $300.000 because he starts buying more things for the house. |
| BUD-05 | Each sub-category and each category shows the original plan, the adjusted plan, what was spent and what is available. The original plan is never overwritten. |
| BUD-06 | When he loads an expense, before saving, he sees how much he has spent in that sub-category, how much is left and how much he should have spent by this point of the month. |
| BUD-15 | "By this point of the month" counts the days since he was paid, over a whole month. Example: with $60.000 in Citas, half way through the month he should have spent $30.000. If he is more than 10% above, it says "vas rápido". |
| BUD-16 | That can be turned off in what is paid all at once, like a rent or the gym. |
