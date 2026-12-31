# Spec: The month and its budget (`BUD`)

- Status: Approved by Joaquin (2026-12-31): delivery 2, and BUD-20 to BUD-24, which come with delivery 3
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

Before delivery 3 (BUD-20, BUD-23), with $150.000 of cards and $200.000 of savings, $1.000.000 − $150.000 − $200.000 − $340.000 = **$310.000** are left to share out.

## Starting the month

| Id | Requirement |
| --- | --- |
| BUD-01 | The month starts when he marks "Cobré" and says how much. The amount of the previous month is already there and he can change it. |
| BUD-07 | The start date is that day, and he can correct it. An expense counts in the month its date falls in. Example: he marks "Cobré" on January 6 but was paid on the 4th; he corrects the date and the expenses of the 4th and the 5th move to January. |
| BUD-08 | The month stays open until the next "Cobré". If he marked it by mistake, he can undo it. |
| BUD-19 | When a month starts, the app shows how much money was left from the previous one, and he can add it as an income. It is never added by itself. Example: $200.000 of December were left without a use; when he builds January he sees them and adds them, or not. |
| BUD-09 | Before the first "Cobré" there is no budget, and the expenses are seen by calendar month. |
| BUD-24 | When he taps "Cobré", the app shows the payments whose date passed and are not marked, and asks which ones he already made. Those stay in the month that ends, and the others go to the new one (CRED-19). |

## Building the budget

| Id | Requirement |
| --- | --- |
| BUD-02 | A proposed budget appears. Each sub-category shows what was estimated and what was spent the previous month, and a suggested amount he can edit. |
| BUD-10 | The suggested amount is what he spent the previous month. If he spent nothing, what he had estimated. If what is already committed is more, BUD-21. |
| BUD-11 | A category shows the sum of its sub-categories. A category without sub-categories has its own estimate. |
| BUD-12 | An expense that goes straight to a category that has sub-categories is seen in a line apart, "Salidas, sin detallar", which can have an estimate too. |
| BUD-03 | While he builds it, he sees how much is left to share out, with the estimates, the cards and the savings already subtracted. If it is negative, he cannot start the month: the app says how much there is to cut and keeps what he built. With zero he can. Once the month has started, an adjustment that leaves it negative is warned about but not stopped, because the money may be already spent. |
| BUD-13 | Until delivery 3, how much he pays of cards this month is a single amount he writes by hand, and he can correct it during the month. From then on BUD-20 replaces it, and the months already started keep the amount he wrote (BUD-23). |
| BUD-20 | Since card purchases count in their category, the estimate of each category already includes them. The app calculates how much he pays of cards and shows it, but does not subtract it apart, because it would count twice. Example: in February Salidas has $30.000 committed in an instalment; if he estimates it at $100.000, he has $70.000 left to spend. |
| BUD-21 | If what is already committed for the month in a category is more than what BUD-10 suggests, the app suggests that. Example: in January he spent $20.000 in Ropa and in February an instalment of $30.000 is due; it suggests $30.000. |
| BUD-23 | BUD-20 to BUD-22 start with the first "Cobré" after delivery 3 is published. The month that is open then ends as it started, with the amount of cards he wrote by hand, so nothing counts twice. |
| BUD-14 | Until delivery 4, the savings of the month are a single amount. From then on they are shared out by goal. |

## During the month

| Id | Requirement |
| --- | --- |
| BUD-18 | He can add another income to the current month (the half-yearly bonus, a freelance job) without closing it, with its amount, date and detail. When he taps "Cobré", the app asks whether a new month starts or it is added to this one. It raises what is left to share out. The amount proposed for the next month (BUD-01) is the salary, without these. Example: he is paid $500.000 of bonus on December 18; he puts $300.000 in savings and leaves $200.000 without a use. |
| BUD-04 | He can adjust or add an estimate, with an optional reason, only for this month or from now on. With "from now on", the next month the app suggests that amount instead of what was spent. Example: he raises Súper to $300.000 because he starts buying more things for the house. |
| BUD-05 | Each sub-category and each category shows the original plan, the adjusted plan, what was spent and what is available. The original plan is never overwritten. |
| BUD-06 | When he loads an expense, before saving, he sees how much he has spent in that sub-category, how much is left and how much he should have spent by this point of the month. |
| BUD-15 | "By this point of the month" counts the days since he was paid, over a whole month. Example: with $60.000 in Citas, half way through the month he should have spent $30.000. If he is more than 10% above, it says "vas rápido". |
| BUD-16 | That can be turned off in what is paid all at once, like a rent or the gym. |
| BUD-17 | A credit card purchase does not add to what was spent in the month he makes it, because the money goes out when he pays the statement. It counts in the months it is paid (CRED-01, CRED-08). Example: headphones for $90.000 on January 10, in a statement he pays on February 5, do not count in January. In the months that BUD-23 leaves as they were, it is marked "con tarjeta, no cuenta todavía" and what he pays comes in through the amount of BUD-13. |
| BUD-22 | In **Mes**, each category shows apart what was spent and what is committed and not paid yet. What is left has both subtracted. "Vas rápido" (BUD-15) only looks at the rest: with $100.000 estimated and $30.000 in an instalment, what he spends day by day is compared with $70.000. |
