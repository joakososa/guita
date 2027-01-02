# Spec: Understanding the phrase (`PHR`)

- Status: Approved by Joaquin (2026-12-28; PHR-13 and the new order of PHR-09 on
  2026-12-31), delivery 1; PHR-14 (2027-01-02), delivery 4
- Decisions: ADR-0016 (Money rules in one module shared by the phone and the server), ADR-0021 (What the app learns: one row per phrase and per word)
- Tests: recorded in `docs/tests/phrase.md` (with the code)

Joaquin says or types an expense as he would tell it: "14 mil, pollo con papas, amigos". The app splits it into data he
can check. He dictates with the microphone of the phone's keyboard, so the app always receives text. Phrases are in
Spanish; all the examples are invented.

| Id | Requirement |
| --- | --- |
| PHR-01 | The amount is understood as he says it: "14 mil", "14.000", "14,000", "catorce mil", "3 mil 500", "40 lucas", "1,5 millones". Cents too: "35,50". |
| PHR-02 | A bare number under 100 is taken in thousands. Example: "14 pollo" shows $14.000 before saving; if it really was $14, he taps the amount and changes it, like any other datum. |
| PHR-03 | A bare number of 100 or more is taken as it is, without asking. |
| PHR-04 | With several numbers, the amount is the one that carries "mil", "$" or "pesos"; if none does, the largest. The others stay in the detail ("2 cafés 9 mil"). |
| PHR-05 | It is in dollars if he says "dólares", "usd", "u$d", "us$" or "verdes". Otherwise it is in pesos. |
| PHR-06 | The date is today unless he says another one: "ayer", "anteayer", "el 5", "5/12", "el 5 de diciembre". It is never in the future: "el 28", said on January 5, is December 28. |
| PHR-07 | The payment method is the Mercado Pago account unless he names another: cash or any of his cards. "Mercado Pago" alone is the account; "tarjeta Mercado Pago" is the card. |
| PHR-08 | "En 3 cuotas" is understood. If he did not name a card, the app asks which one. |
| PHR-09 | The category comes, in this order, from the one he names, from a whole phrase the app learned (`LRN`), from his key words (CAT-09) and from the loose words it learned. If nothing matches, the app asks for it. Example: with "Pepi" as a key word of Citas, "regalo para Pepi" proposes Citas; he corrects it to Regalos once, and the next time that phrase goes to Regalos, while "Pepi" is still from Citas. |
| PHR-10 | The detail is what is left of the phrase, without "gasté", "compré" or "pagué" at the start. |
| PHR-11 | What was understood is updated while he types, without connection and without AI. |
| PHR-12 | Until delivery 4 brings the debts per person: "le presté 30 mil a Caro" adds $30.000 to the category Deuda; "Juan me devolvió 15 mil" subtracts $15.000 there; "le debo 50 mil a Pablo" moved no money yet, so it stays to complete (LOAD-04). |
| PHR-13 | If he says how much each instalment is, the amount is the total: "zapatillas 3 cuotas de 20 mil" is $60.000 in 3 instalments. |
| PHR-14 | The parts of a split expense (EXP-05) are understood: "60 mil cena, 20 mil Juan y 20 mil Caro"; "60 mil cena a medias con Juan", $30.000 each; "60 mil cena entre 3 con Juan y Caro", $20.000 each. He can also enter them or correct them by hand before saving. |
