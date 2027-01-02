# Tests: understanding the phrase (`docs/specs/phrase.md`)

All in `test/phrase.test.ts`. They call the rules directly (`web/rules/phrase.js`), with no browser nor database, with
invented phrases. Most of them are tables: each row is a phrase and what has to come out.

| Requirement | Test | What it proves |
| --- | --- | --- |
| PHR-01 (the amount as he says it) | PHR-01 *(31 phrases)* | "14 mil", "14.000", "14,000", "catorce mil", "3 mil 500", "40 lucas", "1,5 millones", "35,50", "12 con 99"... give the exact amount |
| | PHR-01 every way of writing the same amount reads the same | 143 amounts, each in five ways, always the same number |
| | PHR-01 a person called Lucas is not an amount | "cena con Lucas 14 mil" is $14.000 |
| | PHR-01 without an amount, it is missing | Nothing is made up |
| PHR-02 (under 100, thousands) | PHR-02 under 100 it is taken in thousands *(4)* · it is not taken in thousands when he says pesos *(2)* | "14 pollo" is $14.000 and "$14 caramelo" is $14 |
| PHR-03 (100 or more, as it is) | PHR-03 from 100 on it is taken as it is *(3)* | No question is asked |
| PHR-04 (several numbers) | PHR-04 *(6)* | The marked one or the largest is the amount, and the quantity stays in the detail |
| PHR-05 (dollars) | PHR-05 *(14)* · green things are not dollars | Every way of saying dollars; "porotos verdes" is in pesos |
| PHR-06 (the date) | PHR-06 *(18)* | "ayer", "el 5", "5/12", "el 5 de diciembre", a weekday |
| | PHR-06 a day the previous month does not have… · half a kilo is not a date | "el 30" said in March is January 30; "1/2 kilo" is not February 1 |
| | PHR-06 no day of the year gives a date in the future | 372 combinations of day, month and today |
| PHR-07 (payment method) | PHR-07 *(11)* · a word that is also a card's name does not choose the card by itself | The account by default, cash and each card; "paseo por la ciudad" is not a card |
| PHR-08 (instalments) | PHR-08 *(5)* · without saying which card, the app asks *(3)* | The number of instalments, and the missing card |
| PHR-09 (the category) | PHR-09 *(11)* · if nothing matches… · learned words that point to different categories do not decide · a category he no longer has is never proposed | The order: the named one, the learned one; if not, it asks. "Uber" asks the first time: the code has no word of its own |
| | PHR-09, CAT-07, CAT-09 sub-categories and key words *(14)* · CAT-09 with key words of two categories, the app asks | The new order: named, whole phrase learned, key word, loose word learned. "Pizza, salidas, amigos" is Amigos |
| PHR-10 (the detail) | PHR-10 *(8)* · with only an amount, the detail is missing | The detail comes out clean |
| PHR-11 (while he types) | PHR-11 any half-written phrase can be read | A phrase cut at each letter, and odd texts, never fail |
| | PHR-11 reading is immediate even with everything he could learn in ten years | 200 phrases against 90,000 learned rows in less than 2 seconds in total |
| PHR-12 (lending and owing) | PHR-12 *(4)* · what he owes stays to complete | Lending adds to Deuda, getting it back subtracts, and "le debo" stays to complete |
| PHR-13 (instalments said by their amount) | PHR-13 *(6)* · in dollars too | "3 cuotas de 20 mil" is $60.000; if he says the total too, it is not added twice |
| PHR-14 (the parts of a split expense) | PHR-14 *(14)* · the cents that do not divide are his · in dollars and in instalments… · it does not see parts where there are none *(7)* · a person of the parts still says the category · until the app can save the parts… | Each way of saying it gives the part of each person, and the detail is left clean. "3 mil propina" is not a person |
| DEBT-01, DEBT-02 (who a debt is with) | DEBT-01 *(6)* · paying somebody he owes nothing is an expense like any other | "Le pagué 50 mil a Pablo" pays a debt only if he owes Pablo |
| DEBT-04, DEBT-05 (what he owes, its category and its date) | DEBT-04, DEBT-05 *(6)* | "Para el 20/2" is the next one, never in the past |
| ADR-0021 (what the app learns) | ADR-0021 capitals, accents and punctuation do not matter, and the ñ does | How two texts are compared |

**By hand:** what the keyboard's microphone writes on his phone cannot be automated. It is tried with the screens
(row 7): dictate ten expenses and check that the amount is the one said.
