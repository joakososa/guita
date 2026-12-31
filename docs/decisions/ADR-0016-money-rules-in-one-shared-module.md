# ADR-0016: Money rules in one module shared by the phone and the server

- Status: Accepted (2026-12-27, in the plan)
- Date: 2026-12-28

## Context
The phone has to understand a phrase and show what it means while Joaquin types, without connection (PHR-11, what was
understood is updated without connection and without AI). The server has to give the same numbers to the screens and, later, to
Claude. Written twice, the rules would end up different, and here a difference is money.

## Decision
- The rules (reading a phrase, and later the month, the cards and "¿Lo compro?") are **pure functions in plain
  JavaScript modules** under `web/rules/`. The page imports them as they are and the Worker imports the same files.
- Types are written as JSDoc and checked by `tsc` in CI (`checkJs` for that folder).
- They take everything they need as arguments (today's date, categories, cards, what was learned): no network, no clock,
  no storage.
- **The server has the last word:** it calculates every total that is shown or answered. The phone only anticipates the
  result of the expense being loaded.

## Consequences
- No build step is added (ADR-0003, Stack).
- The rules are tested on their own, with invented cases and limit cases, without a browser or a database.
- The service worker has to keep these files with the rest of the shell. A phone with an old copy may anticipate a
  different number for a moment; what is saved is what the server accepts.
- The rules are public to whoever passes the Access login; they hold no data.
