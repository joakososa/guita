# Tests: dollars (`docs/specs/dollars.md`)

The expenses, in `test/expenses.test.ts`; getting the rate, in `test/dollar.test.ts`, with invented answers of the service
and a fixed clock. The tests never call the real service.

| Requirement | Test | What it proves |
| --- | --- | --- |
| USD-01 (amount, rate and value in pesos) | USD-01 in dollars it keeps the amount, the rate and its value in pesos | Rounded to the cent |
| USD-02 (the cheapest of the two) | USD-02 it uses the cheapest to buy, with its bank and its day · if one bank is missing or useless, it uses the other one *(6)* | Other banks and other kinds of dollar are ignored |
| | USD-02 it asks once a day · before the bank opens it is still the rate of the previous day | At half past midnight it does not keep the previous close for the whole day |
| USD-03 (without today's rate) | USD-03 if the service fails, it uses the last one and says so *(6)* · if there was never one, it says so instead of making one up · a bank that stopped answering does not win with an old price | Service down, slow, or answering nonsense |
| USD-01, USD-02, USD-04 (on the screen) | USD-01, USD-02, USD-04 in dollars it shows the rate, its bank and the pesos, and he can change it (`e2e/load.spec.ts`) · Dollars *(3)* (`test/draft.test.ts`) | Without any rate, it asks for it |
| USD-04 (rate by hand) | USD-04 changing the rate by hand changes its value, and passing it to pesos leaves no rate | |
