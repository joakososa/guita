# Tests: dollars (`docs/specs/dollars.md`)

In `test/expenses.test.ts`. Getting the rate (USD-02, USD-03) comes with row 6 of the plan.

| Requirement | Test | What it proves |
| --- | --- | --- |
| USD-01 (amount, rate and value in pesos) | USD-01 in dollars it keeps the amount, the rate and its value in pesos | Rounded to the cent |
| USD-04 (rate by hand) | USD-04 changing the rate by hand changes its value, and passing it to pesos leaves no rate | |
