# Spec: Debts (`DEBT`)

- Status: Approved by Joaquin (2027-01-02), delivery 4
- Decisions: ADR-0017 (Amounts in cents, with their currency), ADR-0018 (Totals and instalments are computed; dated values
  hold from a month on)
- Tests: recorded in `docs/tests/debts.md` (with the code)

What he owes and what others owe him, per person. All the amounts and names here are invented.

**Example.** In January he lends $30.000 to Caro, who gives him back $10.000. Pablo pays a $50.000 ticket for him, to be paid
back on February 20.

| | When | Category | Debts |
| --- | --- | --- | --- |
| "le presté 30 mil a Caro" | January 10 | Deuda +$30.000 | Caro owes him $30.000 |
| "Caro me devolvió 10 mil" | January 25 | Deuda −$10.000 | Caro owes him $20.000 |
| "le debo 50 mil a Pablo", of Salidas, for February 20 | January 26 | nothing yet | He owes Pablo $50.000 |
| He marks it as paid in **Vence** | February 20 | Salidas +$50.000 | Nothing with Pablo |

| Id | Requirement |
| --- | --- |
| DEBT-01 | He records what he owes and what others owe him, per person, in pesos or in dollars, with or without a date. He loads it with a phrase, like any expense, or from **Más**, "Deudas". Example: "le presté 30 mil a Caro" and Caro appears in "Te deben" with $30.000. |
| DEBT-02 | He can record partial payments and see how much is left. Example: "Caro me devolvió 10 mil" and Caro owes him $20.000. What they give him back is not an income. |
| DEBT-03 | Lending, or paying a debt, adds to the category Deuda, and what they give him back subtracts there. Deuda does not count in "Dónde gasto más" (VIEW-06). Example: he lends $30.000 and gets back $10.000 in the same month; $20.000 are left in Deuda. |
| DEBT-04 | Recording that he owes something moves no money: it counts on the day he pays it. When he records it he can choose the category of what it was; if he does not, it goes to Deuda. Example: Pablo paid him a $50.000 ticket. If he chooses Salidas, it counts in Salidas when he pays Pablo. |
| DEBT-05 | What he owes with a date appears in **Vence**, like any payment, and is committed in its category (BUD-22). Example: "Pagarle a Pablo, $50.000", on February 20. What others owe him does not appear in **Vence** and does not add to the budget until they give it back. |
| DEBT-06 | If somebody has several debts, a payment goes first to the oldest one. Pesos and dollars go apart. Example: Juan owes him $20.000 of a dinner and $15.000 of a taxi. He gives back $25.000: the dinner is settled and $10.000 of the taxi are left. |
| DEBT-07 | What he buys with somebody else's card (CRED-12) adds to what he owes that person, and goes down with each payment he marks in **Vence**. Example: $60.000 in 3 instalments with Ana's card. Debts says $60.000, and $40.000 after the first one. He does not load it twice. |
| DEBT-08 | He can record what was already owed before he started using Debts, without moving money of this month. Example: Juan owes him $40.000 since October. He records it as "de antes" and Deuda does not change; when Juan gives it back, it subtracts $40.000 in that month. |

Left out: interests, and reminding somebody that they owe him. The loans already loaded with "le presté" (PHR-12) stay in the
category Deuda and do not go to Debts by themselves: if he wants to follow them, he records them as "de antes" (DEBT-08) and
they do not count twice. What "le debo" left to complete does go to Debts by itself.
