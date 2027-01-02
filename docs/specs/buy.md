# Spec: "¿Lo compro?" (`BUY`)

- Status: Approved by Joaquin (2027-01-02), delivery 4
- Decisions: ADR-0016 (Money rules in one module shared by the phone and the server), ADR-0018 (Totals and instalments are
  computed; dated values hold from a month on)
- Tests: recorded in `docs/tests/buy.md` (with the code)

Before he buys something, he asks. The answer comes from fixed rules, without AI, and nothing is saved. All the amounts and
cards here are invented.

**Example.** On January 3 he wants headphones for $90.000, in 3 instalments with the card Azul, in Salidas. In January he
pays nothing.

| Salidas | February | March | April |
| --- | --- | --- | --- |
| Budget (February is not built yet: the one of January) | $100.000 | $100.000 | $100.000 |
| Already taken by instalments of other purchases | $80.000 | $40.000 | $0 |
| Free | $20.000 | $60.000 | $100.000 |
| Instalment of the headphones | $30.000 | $30.000 | $30.000 |
| Does it fit? | **No, $10.000 short** | Yes | Yes |

It answers: "No te conviene. En febrero te quedan $20.000 en Salidas y la cuota es de $30.000", and says that it used the
budget of January.

| Id | Requirement |
| --- | --- |
| BUY-01 | He says what he wants to buy, its price, its category and how he would pay it. The app answers without saving anything, and always with the reason. **"No te conviene"**: what is left in the category is not enough, it breaks a card rule (CRED-07), or the instalments of a month go over his limit (CRED-18). **"Pensalo"**: it is enough, but he is spending faster than the month (BUD-15), or he would have to touch what he sets aside for a goal. **"Dale"**: none of that. |
| BUY-02 | It looks at every month in which he would pay. From the account it is this month; with a card, the months of each instalment (CRED-01). For a month he has not built yet, it supposes the same budget as the current one, and says so. |
| BUY-03 | Under the answer he sees how the next months look with the purchase and without it. If he changes the price or the instalments, it is updated at once. |
| BUY-04 | It reminds him of a goal. Example: "Equivale a 2 meses de ahorro para el viaje". It is only a fact: it does not change the answer. |
| BUY-05 | It has its own tab. If he has not built any month yet, it only looks at his card rules, and says so. |
