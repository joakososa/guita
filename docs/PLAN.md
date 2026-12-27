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
| 1 | Rename `ping` to `guita`: configuration, `AGENTS.md`, README, this plan | In review | — |
| 2 | Cloudflare, by Joaquin: D1 database, Access application (README, Setup 1 and 3); its database id in `wrangler.jsonc` | To do | 1 |
| 3 | Specs of delivery 1, ADRs of the technical decisions, design rules, contracts | To do | Joaquin's OK to the specs proposed in the chat |
| 4 | Reading a phrase (amount, currency, date, card, category), with its tests | To do | 3 |
| 5 | Database and API: expenses, categories, learned words, download | To do | 1, 3 |
| 6 | Dollar rate (Bancor and Ciudad) | To do | 3 |
| 7 | Screens: visual base, Cargar, Días, Más | To do | 4, 5 |
| 8 | The notes example goes | To do | 7 |
| 9 | Workers Builds and secrets, by Joaquin (README, Setup 4 to 6); the app on his phone. **Delivery 1 in use** | To do | 2, 6, 7, 8 |
| 10 | Specs and contracts of delivery 2 | To do | 3 |
| 11 | Month rules: spent, left, suggested, where the spending should be by today | To do | 10 |
| 12 | Database and API: months, estimates, adjustments | To do | 5, 10 |
| 13 | Screens: Mes, building the month, the bar when loading. **Delivery 2 in use** | To do | 7, 11, 12 |
| 14 | Specs and contracts of delivery 3 | To do | 10 |
| 15 | Card rules: the month each payment falls in, installments, dollars | To do | 11, 14 |
| 16 | Database and API: cards, recurring expenses, payments, statements | To do | 12, 14 |
| 17 | Screens: Vence, statement, rules. **Delivery 3 in use** | To do | 13, 15, 16 |
| 18 | Specs and contracts of delivery 4 | To do | 14 |
| 19 | Debts and splitting an expense | To do | 17, 18 |
| 20 | Savings goals | To do | 13, 18 |
| 21 | "¿Lo compro?" **Delivery 4 in use** | To do | 15, 17, 18, 20 |
| 22 | MCP connector for Claude, with its own tools | To do | 19, 20 |
| 23 | Trial of push notifications on Joaquin's Android | To do | 9 |
| 24 | Due date reminders | To do | 17, 23 |
| 25 | Task in Libreta (needs a small change in `libreta`) | To do | 17 |
| 26 | Second person | To do | 9 |

**Parallel work:** 1 and 3 can run together; then 4, 5 and 6. In each delivery, the rules and the server (11 and 12,
15 and 16). 19 and 20, once their contract is merged. 22 to 26 among themselves. Not to share: the contracts and
`src/app.ts` (one PR at a time) and `web/`. Steps 2 and 9 only Joaquin can do. His review is the bottleneck, so at
most two PRs are open at once.
