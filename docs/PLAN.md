# Plan

Build order and status. Updated by Claude in every PR.

The code, specs and ADRs 0001–0015 come from the `ping` template. The requirements were agreed with Joaquin in the
chat and tried on a prototype with invented data (2026-12-24); each delivery turns its part into specs. Five small
deliveries and one of extras: each one is used for real before the next one starts.

1. **Load:** an expense in pesos or dollars from a phrase, the days, download of all the data.
2. **The month:** payday, budget, adjustments, where the money goes.
3. **Cards:** the month each purchase is paid in, installments, recurring expenses, due dates, statements, rules.
4. **Debts, savings and "¿Lo compro?"**
5. **Claude:** the MCP connector.
6. **Extras:** reminders, a task in Libreta, a second person.

Goal, not a promise: deliveries 1 and 2 by 2027-01-04, the first payday of the year.

| # | PR or step | Status | Depends on |
| --- | --- | --- | --- |
| 1 | Rename `ping` to `guita`: configuration, `AGENTS.md`, README, this plan | Done (#1, 2026-12-28) | — |
| 2 | Cloudflare, by Joaquin: D1 database, Access application (README, Setup 1 and 3); its database id in `wrangler.jsonc` | Created 2026-12-28; the id in review with 3 | — |
| 3 | Specs of delivery 1 (approved 2026-12-28), ADRs of the technical decisions, design rules | Done (#2, 2026-12-31) | — |
| 3b | Database of delivery 1: contract and tables; spec of his cards (CARD-01, approved 2026-12-31) | Done | 3 |
| 4 | Reading a phrase (amount, currency, date, card, category), with its tests | Done | 3 |
| 5 | API with its contract: users, categories and cards | Done | 3b |
| 5b | API: expenses and what the app learns from them | Done | 4, 5 |
| 5c | API: totals per day and month, what was learned (see, forget), downloads | Done | 5b |
| 6 | Dollar rate (Bancor and Ciudad) | Done | 3b |
| 7 | Screens: visual base and Cargar | Done | 5b, 6 |
| 7b | Screens: Días and Descartados (and the menu Más, where it lives) | Done | 5c, 7 |
| 7c | Screens: Más (categories, cards, what was learned, downloads) and the categories of the first time | Done | 5c, 7 |
| 8 | The notes example goes: server, MCP tools, specs; the PWA spec speaks of expenses | Done | 7b, 7c |
| 8b | Sub-categories and key words (CAT-07, CAT-09): specs, database, API | Done | 8 |
| 8c | Rules: key words in the phrase (PHR-09), totals per category (CAT-08), his list as text (CAT-10) | Done | 8b |
| 8d | The same, on the screens | Done | 8c |
| 9 | Workers Builds and secrets, by Joaquin (README, Setup 4 to 6); the app on his phone. **Delivery 1 in use** | In progress: deployed 2026-12-31, the check on his phone is left | 2, 6, 8d |
| 10 | Specs and contracts of delivery 2 | Done (#17, 2026-12-31); the contracts go with the code of 12, as in delivery 1 | 3 |
| 11 | Month rules: spent, left, suggested, where the spending should be by today | Done (#18, 2026-12-31) | 10 |
| 12 | Database and API: months, estimates, adjustments | Done (#19, 2026-12-31) | 5b, 11 |
| 12b | The same: other incomes and what was left over (BUD-18, BUD-19), pace off (BUD-16) | Done (#20, 2026-12-31) | 12 |
| 13 | Screens: "Cobré", building the month, and Mes with the budget | Done (#21, 2026-12-31) | 7b, 11, 12b |
| 13a | Mes: inside a category, its expenses, adjusting it | Done (#22, 2026-12-31) | 13 |
| 13c | Mes: where he spends the most, deviations, past months | Done (#23, 2026-12-31) | 13a |
| 13d | Mes: other incomes, and correcting or undoing the month | Done (#24, 2026-12-31) | 13c |
| 13b | Días with his months (VIEW-08) | Done (#25, 2026-12-31) | 13d |
| 13e | The bar when loading (BUD-06). **Delivery 2 in use** | Done (#26, 2026-12-31) | 13b |
| 14 | Specs of delivery 3 (approved 2026-12-31); the contracts go with the code of 16 | Done (#27, 2026-12-31) | 10 |
| 15 | Card rules: when each payment is due and in which month it counts, instalments, dollars, recurring | Done (#28, 2026-12-31) | 11, 14 |
| 15b | The same: cards inside the budget (BUD-20 to BUD-22), next months (CRED-05), his rules (CRED-07, CRED-18) | Done (#29, 2026-12-31) | 15 |
| 16 | Database and API: dates and owner of the cards (ADR-0024) | Done (#30, 2026-12-31) | 12, 14 |
| 16b | The same: recurring expenses, and the instalments from before Guita (CRED-14) | Done (#31, 2026-12-31) | 16 |
| 16c | The same: payments, taxes and charges, and his rules | Done (#32, 2026-12-31) | 15b, 16b |
| 16d | The cards inside the budget, on the server and in Mes; the amount written by hand goes away | Done (#33, 2026-12-31) | 16c |
| 17a | Screens: cards and rules (CRED-02, CRED-07, CRED-11, CRED-12, CRED-18) | Done (#34, 2026-12-31) | 13b, 16d |
| 17b | The same: what a card purchase does to the budget, and his rules, when loading; what each category has to pay | Done (#35, 2026-12-31) | 17a |
| 17c | The same: recurring expenses, "Se repite cada mes" and the instalments from before Guita | Done (#36, 2026-12-31) | 17b |
| 17d | The same: Vence and the statement of a card (VIEW-05, VIEW-09, CRED-05, CRED-06, CRED-08) | Done (#37, 2026-12-31) | 17c |
| 17 | The same: "Cobré" with what was not marked (BUD-24). **Delivery 3 in use** | Done (#38, 2026-12-31) | 17d |
| 18 | Specs of debts and split expenses (approved 2027-01-02); the contracts go with the code of 19 | In review | 14 |
| 18b | Specs of the savings goals (approved 2027-01-02); the contracts go with the code of 20 | In review | 14 |
| 18c | Spec of "¿Lo compro?" (approved 2027-01-02) | In review | 14 |
| 19a | The phrase understands the parts of an expense and who a debt is with (PHR-14, DEBT-01) | In review | 18 |
| 19b | Debt rules: how much each person owes, and where each payment counts | In review | 18 |
| 19c | People and the part of an expense that is with somebody: ADR-0025 (approved 2027-01-02), database and API | In review | 18 |
| 19d | Debts without money having moved (DEBT-04, DEBT-08): database and API | In review | 19b, 19c |
| 19e | Each part in its category, and debts with a date in the budget and the payments (EXP-07, DEBT-05) | In review | 19d |
| 19f | Debts on the screen: what is owed in Más, and paying it in Vence and at Cobré (DEBT-01 to DEBT-08) | In review | 17, 19e |
| 19g | Splitting an expense, and loading a loan or what gives it back with a phrase (EXP-05, PHR-14, DEBT-01, DEBT-02) | In review | 19a, 19f |
| 19 | "Le debo" goes to the debts, also the ones left to complete (DEBT-04) | In review | 19g |
| 20a | Goal rules: how much he saved and how long it takes (GOAL-02, GOAL-04, GOAL-05) | In review | 18b |
| 20 | Savings goals: database, API and screens; their ADR is being agreed in the chat | To do | 13, 20a |
| 21a | "¿Lo compro?": the answer and its reasons (BUY-01, BUY-02, BUY-05) | In review | 18c |
| 21b | "¿Lo compro?": its screen (BUY-01 to BUY-03, BUY-05) | In review | 17, 21a |
| 21 | "¿Lo compro?" reminds him of a goal (BUY-04). **Delivery 4 in use** | To do | 20, 21b |
| 22 | MCP connector for Claude, with its own tools | To do | 19, 20 |
| 23 | Trial of push notifications on Joaquin's Android | To do | 9 |
| 24 | Due date reminders | To do | 17, 23 |
| 25 | Task in Libreta (needs a small change in `libreta`) | To do | 17 |
| 26 | Second person | To do | 9 |

**Parallel work:** after 3, rows 3b, 4 and 6 can run together; then 5. In each delivery, the rules and the server (11 and 12,
15 and 16). 19 and 20, once their contract is merged. 22 to 26 among themselves. Not to share: the contracts and
`src/app.ts` (one PR at a time) and `web/`. Steps 2 and 9 only Joaquin can do. His review is the bottleneck, so at
most two PRs are open at once.
