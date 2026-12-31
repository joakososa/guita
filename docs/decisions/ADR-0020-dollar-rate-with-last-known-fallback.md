# ADR-0020: Dollar rate: Bancor and Ciudad, with the last one as fallback

- Status: Accepted (2026-12-27, in the plan)
- Date: 2026-12-28

## Context
USD-02 (it uses the cheapest official dollar to buy between Bancor and Ciudad). ComparaDólar publishes both for free, but it
is someone else's service: it can change or go down.

## Decision
- The **server** asks ComparaDólar when the app opens and the saved rate is not from today, and keeps the answer: bank, rate
  and time. The phone never calls it.
- It uses the cheaper of the two. If one is missing, the other one.
- If the source fails or answers something out of any reasonable range, the last saved rate is used, with its date in sight
  (USD-03). With none, the app asks him.
- A rate set by hand holds for that expense only (USD-04).
- No scheduled task: Cloudflare's free plan allows 5 per account, and the first one is for the due date reminders.

## Consequences
- A broken source never stops an expense from being saved.
- Changing the source touches one file.
- Tests use saved invented answers, never the real service.
