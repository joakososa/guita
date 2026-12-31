# Architecture

How `guita` is built. The decisions behind each part are the ADRs linked here (index:
[`decisions/README.md`](decisions/README.md)); what the system does is in [`specs/`](specs/).

## Components

```
browser / Android PWA ──▶ Cloudflare Access (only Joaquin) ──▶ Worker "guita" ──▶ D1 "guita"
                                                                ├─ web/    static PWA (no Worker code runs)
                                                                └─ /api/*  JSON API, re-checks the Access JWT
```

| Part | Where it runs | Code | Decisions |
| --- | --- | --- | --- |
| Gate | Cloudflare Access, one self-hosted application per system hostname, one allowed email | — | ADR-0004 |
| JWT re-check | Worker, on every `/api/*` request; fails closed if configuration is missing | `src/core/access.ts` | ADR-0004 |
| HTTP API | Worker (Hono), JSON, `Cache-Control: no-store` | `src/app.ts`; one file per subject in `src/` | ADR-0003, ADR-0005, ADR-0007 |
| Audit log | Same D1 batch as each write; actor `pwa` | `src/core/audit.ts` | ADR-0006 |
| Database | D1 (SQLite), migrations applied on every deploy | `migrations/` | ADR-0003, ADR-0006 |
| Money rules | The same plain JavaScript files in the page and in the Worker, no network nor storage | `web/rules/` | ADR-0016 |
| PWA | Static assets served by Cloudflare without running the Worker; plain HTML/CSS/JS, service worker caches the shell, never `/api/*` | `web/` | ADR-0003, ADR-0009 |

## Stack
Cloudflare Workers (Free plan) + D1, TypeScript (strict), Hono, `jose` for JWT verification; PWA in plain HTML/CSS/JS with no build step (ADR-0003). Code, API, database and docs in English;
UI text in Spanish (ADR-0010).

## Template
Created from `ping`; `src/core/` was copied from it, not shared as a package (ADR-0002). `guita` has its own repo,
Worker, D1 database and Access application. The MCP connector of the template (ADR-0013) comes back in row 22 of the
plan, with tools of its own.

## Data
Amounts are integer cents with their currency (ADR-0017); totals and instalments are computed, not
stored (ADR-0018); there is a table of users, and every other row belongs to one of them (ADR-0019). The dollar rate comes from ComparaDólar through the
Worker, with the last one as fallback (ADR-0020). A month is a row of `budgets` and each estimate a row that is never overwritten; the month of an
expense comes from its date (ADR-0023). The dates of a card and the amount of what repeats are one row per change, and a payment
is a row only when he marks it (ADR-0024). What the app learns is one row per different phrase and word (ADR-0021).

## Build, test and deploy
- **CI** (GitHub Actions, every push to any branch, no secrets): typecheck and Vitest inside the Workers runtime
  with a real local D1 (ADR-0003); PWA browser tests with Playwright against a test-only Worker that plays Access
  (ADR-0011); gitleaks over the whole history (ADR-0012).
- **Deploy:** Workers Builds deploys `main` on merge (migrations, then the Worker). No Cloudflare token in GitHub;
  `workers_dev` and `preview_urls` off, so the custom domain behind Access is the only entry (ADR-0008).

## Docs
Design rules of the screens: [`design.md`](design.md). Working method: [`AGENTS.md`](../AGENTS.md) (ADR-0014). Contracts: [`contracts/openapi.yaml`](contracts/openapi.yaml)
(HTTP API) and [`contracts/database.odcs.yaml`](contracts/database.odcs.yaml) (D1 schema), each
checked by a contract test (`test/contract-*.test.ts`).
