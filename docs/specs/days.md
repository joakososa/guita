# Spec: The days (`DAY`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0016 (Money rules in one module shared by the phone and the server)
- Tests: recorded in `docs/tests/days.md` (with the code)

He pays almost everything with Mercado Pago, so its history is his source of truth. Here he compares at a glance whether
anything is missing.

| Id | Requirement |
| --- | --- |
| DAY-01 | He sees the expenses per day, from newest to oldest, with the count and the total of each day. What was paid with a card adds up apart. |
| DAY-02 | Each day says how many movements were with Mercado Pago, to compare them with its history. He marks nothing by hand: every expense counts except those loaded with cash or a card (PHR-07). |
| DAY-03 | One to complete counts in the day's number, with its mark. Without an amount, it does not add to the total. |
| DAY-04 | At the top he sees the month: count, most expensive day and a chart per day with the colour of each category. |
| DAY-05 | He can see past months. Until delivery 2, the month is the calendar one. |
