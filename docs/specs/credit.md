# Spec: Cards, instalments and due dates (`CRED`)

- Status: Approved by Joaquin (2026-12-31), delivery 3
- Decisions: ADR-0016 (Money rules in one module shared by the phone and the server), ADR-0017 (Amounts in cents, with
  their currency), ADR-0018 (Totals and instalments are computed; dated values hold from a month on)
- Tests: recorded in `docs/tests/credit.md` (with the code)

What he buys with a card is paid later. This says when each payment is due, in which month it counts, and warns him when a
purchase goes against his own rules. All the amounts, cards and names here are invented.

**Example.** He is paid on the 4th of each month. The card "Azul" closes on the 25th and is due on the 5th; he pays its
dollars on the 28th.

| What | When | February | March | April |
| --- | --- | --- | --- | --- |
| Headphones, $90.000 in 3 instalments | January 10 | $30.000 | $30.000 | $30.000 |
| Jacket, $60.000 in one payment | January 27, after it closed | | $60.000 | |
| Music app, US$ 10 a month at $1.500 | every month | $15.000 | $15.000 | $15.000 |
| **Total** | | **$45.000** | **$105.000** | **$45.000** |

The US$ 10 he pays on February 28 come out of February, because the next "Cobré" is on March 4. In January only the US$ 10
of January 28 count.

## His cards

| Id | Requirement |
| --- | --- |
| CRED-02 | Each card has its closing day and its due day. If he edits them, they change that month and the following ones, never the previous ones. |
| CRED-09 | A purchase made on the closing day goes into that statement. From the next day on, into the next one. |
| CRED-11 | Until he sets the dates of a card, its purchases are marked "no cuenta todavía" and the app asks him for the dates. When he sets them, the purchases he had already loaded take their place by themselves. |
| CRED-12 | A card can belong to somebody else. What he buys with it appears in **Vence** as a payment to that person, with its date. It counts only once, in the category of the purchase, and not in Deuda too. In instalments there is one payment a month, and he loads the purchase only once. Example: he loads $60.000 in 3 instalments with Ana's card, and "Pagarle a Ana, $20.000" appears by itself on February 5, March 5 and April 5. |
| CRED-14 | He loads once the instalments of purchases made before Guita: detail, category, card, how much each one is and how many are left. Example: "heladera, 4 of $50.000" adds $50.000 a month from the next statement on. |

## In which month it counts

| Id | Requirement |
| --- | --- |
| CRED-01 | A card purchase counts in the month it is paid; in instalments, one part in each month. It keeps its category. |
| CRED-08 | A payment counts in the month he makes it, like any expense: the one that started with the last "Cobré". Until he marks it as paid, its due date is used. When he marks it, today's date is already there and he can correct it. Example: it is due on February 3 and he is paid on the 5th; if he pays it on the 3rd, it counts in January. |
| CRED-19 | A payment can be late. If it is due on February 3 and he pays it on the 5th, after tapping "Cobré", it counts in February. He does not have to move anything: what was not paid goes to the new month by itself. |
| CRED-13 | If the amount does not divide evenly, the cents left go in the first instalment, so the sum is always the total. |

## Dollars

| Id | Requirement |
| --- | --- |
| CRED-04 | What he buys in dollars with a card has its own payment date, before the one of the pesos. Its value in pesos is an estimate until he marks the payment and says how many pesos it cost. He does not record the purchase of those dollars apart. Example: US$ 10 estimated at $15.000; when he pays he puts $15.500, and its category counts $15.500. |
| CRED-15 | If he pays several purchases in dollars together, he puts a single amount and the app shares it out by the dollars of each one. Example: US$ 10 of music and US$ 30 of a game cost him $62.000, that is $1.550 each: $15.500 of music and $46.500 of the game. The dollars and the pesos of a statement are two payments, and each one counts by its own date (CRED-08). |

## Recurring expenses

| Id | Requirement |
| --- | --- |
| CRED-03 | A recurring expense repeats every month until he stops it. Its amount is edited from that month on. The ones that do not go on a card work the same, and can have a due day, which is optional. Example: rent, $300.000, on the 10th, from the account. Without a day it appears in **Vence** as "sin fecha" and counts once a month. |
| CRED-16 | He creates them in **Más**, "Gastos recurrentes", or by marking "Se repite cada mes" when he loads an expense. The ones on a card go into each statement by themselves. |
| CRED-17 | When he marks as paid one that is not on a card, he can correct the amount of that month only. Example: electricity is $40.000 and this month it was $46.000. It counts as CRED-08 says, and he does not have to load it as an expense too. |

## The statement

| Id | Requirement |
| --- | --- |
| CRED-06 | Each statement shows how many purchases it has, the list, the total and how much the previous month was, to compare it with the real one. He copies there the taxes and charges, which go to the category "Cargos de tarjeta". |
| CRED-05 | He sees how much is due in each of the next months, with what is already committed today: the purchases and instalments on cards, and the recurring expenses, on a card or not. For the months that have not started, the app supposes that he is paid on the same day as the last time. |

## His rules

| Id | Requirement |
| --- | --- |
| CRED-07 | If a purchase goes against his card rules, the app warns him before saving, but does not stop him. The rules are: only large purchases, in dollars or subscriptions; and a limit per month for all the instalments of all the cards. He can change them. |
| CRED-18 | He sets in the app from what amount a purchase is large and what the limit is. A rule left empty does not warn. The limit only adds up purchases in 2 instalments or more. Example: with a limit of $70.000 and the headphones above, a fridge of $600.000 in 12 instalments of $50.000 says "Con esta compra vas a pagar $80.000 de cuotas en febrero, marzo y abril. Tu tope es $70.000". |

Left out of delivery 3: paying the minimum or a part of a statement (the app supposes he pays it all), and recurring
expenses that are not monthly. CRED-10 (moving a purchase to another statement) was proposed and dropped.
