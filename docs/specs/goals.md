# Spec: Savings goals (`GOAL`)

- Status: Approved by Joaquin (2027-01-02), delivery 4
- Decisions: ADR-0017 (Amounts in cents, with their currency), ADR-0018 (Totals and instalments are computed; dated values
  hold from a month on), ADR-0023 (A month is a row of `budgets`, and every estimate is a row that is never overwritten)
- Tests: recorded in `docs/tests/goals.md` (with the code)

What he puts aside each month, and for what. All the amounts here are invented.

**Example.** The goal "Viaje" is $1.200.000 and he already had $300.000 when he created it.

| | Set aside | Spent from the goal | Saved | Left to reach it |
| --- | --- | --- | --- | --- |
| When he creates it | | | $300.000 | $900.000 |
| January | $100.000 | | $400.000 | $800.000 |
| February | $100.000 | | $500.000 | $700.000 |
| March | $100.000 | | $600.000 | $600.000 |

In March he still needs $600.000 and sets aside $100.000 a month on average: "te faltan 6 meses".

| Id | Requirement |
| --- | --- |
| GOAL-01 | He can have goals with a name and a total amount. When he builds each month he decides how much goes to each one, and he can change it during the month. It comes out of the salary, but it is neither an expense nor a category. Example: "Viaje, $1.200.000"; in January he sets aside $100.000. |
| GOAL-02 | He can record a purchase paid with what he saved. It lowers the goal and does not count against the budget of the month. Example: he saved $500.000 for the trip and buys the ticket, $300.000. $200.000 are left, and the budget of January does not change. |
| GOAL-03 | A goal can be in pesos or in dollars. In one in dollars, when he sets money aside he says how many pesos it took and how many dollars he bought. Example: he sets aside $150.000, buys US$ 100, and the goal goes up US$ 100. |
| GOAL-04 | When he creates a goal he can say how much he already has. It does not come out of any month. |
| GOAL-05 | Each goal shows how much he saved, how much he sets aside a month and how long it takes at that pace. Example: $600.000 are left and he sets aside $100.000 a month on average, so it says "te faltan 6 meses". |
| GOAL-06 | When he builds the month, each goal comes with what he set aside the previous month, and he can change it. The single "Ahorro" of today (BUD-14) stays as "Ahorro sin objetivo", and what he already put there is kept. |
