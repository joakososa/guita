# Spec: Splitting an expense, and refunds (`EXP`)

- Status: Approved by Joaquin (2027-01-02), delivery 4
- Decisions: ADR-0017 (Amounts in cents, with their currency), ADR-0018 (Totals and instalments are computed; dated values
  hold from a month on)
- Tests: recorded in `docs/tests/split.md` (with the code)

He pays for everybody and they give him back their part. All the amounts and names here are invented. The ids start at 05:
they keep the one they had when they were agreed. How he says it in a phrase is PHR-14, in [`phrase.md`](phrase.md).

| Id | Requirement |
| --- | --- |
| EXP-05 | He can split a payment in parts: his own, and what each person owes him. Example: he pays a dinner of $60.000, and Juan and Caro owe him $20.000 each. Salidas counts $20.000, Deuda $40.000, and each one appears in "Te deben" (DEBT-01). When they give it back, Deuda goes down. |
| EXP-06 | A refund lowers the expense; it is not an income. Example: he returns a jacket and loads "me reembolsaron 40 mil, ropa". Ropa goes down $40.000 in the month the money arrives. If it goes to the card, it goes down in the statement it enters. |
| EXP-07 | If he paid it with a card, his part and theirs count in the months he pays the statement (CRED-01), but they owe it to him from the first day. Example: the dinner above with the card Azul, on January 10: in January nothing counts, in February Salidas counts $20.000 and Deuda $40.000, and since January 10 Juan and Caro owe him $20.000 each. |
