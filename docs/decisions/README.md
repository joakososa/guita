# Decisions (ADRs)

One file per decision: `ADR-NNNN-<title>.md`. Status starts as **Proposed**; Joaquin approves it → **Accepted
(date)**. An accepted ADR is never deleted or edited; only a line under its status is added (`Superseded by …` or
`Amended by …`). Rules: ADR-0001, as amended by ADR-0014.

| ADR | Status | Decides |
| --- | --- | --- |
| [0001](ADR-0001-record-decisions-as-adrs.md) | Accepted (2026-11-26); amended by 0014 | Decisions are recorded as ADRs; accepted ADRs are immutable except for supersede notes |
| [0002](ADR-0002-one-repo-per-system-ping-as-template.md) | Accepted (2026-11-26) | One repo per system; `ping` is the template; `src/core/` is copied, not shared as a package |
| [0003](ADR-0003-stack.md) | Accepted (2026-11-26) | Cloudflare Workers + D1, TypeScript, Hono, Vitest in the Workers runtime; plain HTML/JS PWA |
| [0004](ADR-0004-access-gate-and-jwt-recheck.md) | Accepted (2026-11-26) | Cloudflare Access gates every system; the Worker re-verifies the JWT, checks one allowed email and fails closed |
| [0005](ADR-0005-optimistic-concurrency-with-version.md) | Accepted (2026-11-26) | Writes carry the integer `version` they read; stale writes get 409, never overwrite |
| [0006](ADR-0006-soft-delete-and-audit-log.md) | Accepted (2026-11-26) | No hard deletes; every write is audited in `audit_log` in the same transaction |
| [0007](ADR-0007-idempotent-create-with-client-ids.md) | Accepted (2026-11-26) | Clients generate UUIDs, so offline retries never duplicate |
| [0008](ADR-0008-deploy-with-workers-builds.md) | Accepted (2026-11-26) | Deploy on merge with Workers Builds; no Cloudflare token in GitHub; workers.dev and previews off |
| [0009](ADR-0009-pwa-refresh-on-focus.md) | Accepted (2026-11-26) | PWA refreshes on open/focus (not live); cached shell; offline queue for creations |
| [0010](ADR-0010-english-names.md) | Accepted (2026-11-26) | Code, API, database and docs in English; only the UI text is in Spanish |
| [0011](ADR-0011-browser-tests-with-playwright.md) | Accepted (2026-11-29) | PWA requirements tested with Playwright in CI against a test-only Worker that plays Access |
| [0012](ADR-0012-secret-scan-with-gitleaks.md) | Accepted (2026-11-29) | Every repo from the template scans its whole git history with a pinned gitleaks on every push |
| [0013](ADR-0013-mcp-connector-with-access-managed-oauth.md) | Accepted (2026-11-29) | MCP connector at stateless `POST /mcp`, authenticated by Access Managed OAuth on the same Access app; the Worker re-checks the same JWT |
| [0014](ADR-0014-sdd-working-template.md) | Accepted (2026-12-13) | `AGENTS.md` from Joaquin's SDD template; specs are functional only, implementation goes in ADRs; OpenAPI and ODCS contracts with contract tests; plan and architecture in their own files |
| [0015](ADR-0015-implementation-details-out-of-the-specs.md) | Accepted (2026-12-14) | `ping`'s specs rewritten as functional requirements (same ids and behavior); where each removed implementation detail lives now (contracts, ADRs) |
| [0016](ADR-0016-money-rules-in-one-shared-module.md) | Accepted (2026-12-27) | The money rules are pure functions in plain JavaScript, the same files for the phone and the server; the server has the last word |
| [0017](ADR-0017-amounts-in-cents-with-currency.md) | Accepted (2026-12-27) | Amounts are integer cents with their currency; dollars keep the rate, their value in pesos and the real pesos paid |
| [0018](ADR-0018-computed-totals-and-values-from-a-month.md) | Accepted (2026-12-27) | Totals and instalments are computed, not stored; values that change hold from a month on |
| [0019](ADR-0019-users-table-and-owner-of-every-row.md) | Accepted (2026-12-30) | A `users` table with id and email; every other table has a `user_id` from the first migration, set by the server |
| [0020](ADR-0020-dollar-rate-with-last-known-fallback.md) | Accepted (2026-12-27) | The server asks ComparaDólar for the rate; if it fails, the last one with its date, or by hand |
| [0021](ADR-0021-learned-phrases-and-words.md) | Accepted (2026-12-30) | What is learned is one row per different phrase and word, never combinations; limits so it does not grow without control |
| [0022](ADR-0022-subcategories-and-key-words-in-the-categories-table.md) | Accepted (2026-12-31) | A sub-category is a row of `categories` with `parent_id`, one level, with the colour of its category; his key words are a list in the same row |
| [0023](ADR-0023-budgets-and-one-row-per-estimate.md) | Accepted (2026-12-31) | A month is a row of `budgets`, a draft until he confirms it; every estimate and adjustment is a row that is never overwritten; an expense falls in a month by its date |
| [0024](ADR-0024-cards-recurring-and-payments.md) | Accepted (2026-12-31) | One row per change of the dates of a card and of the amount of a recurring expense; a payment is a row only when he marks it; instalments, statements and due dates are computed |
| [0025](ADR-0025-people-shares-and-debts.md) | Accepted (2027-01-02) | A table of people; an expense says which part is with somebody; a debt is a row only if no money moved; how much is left is computed |
