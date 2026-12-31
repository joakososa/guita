# guita

Joaquin's personal finance app: load an expense with a phrase, build the month's budget, and see what is left, what is
due and whether a purchase is a good idea. Created from the [`ping`](https://github.com/joakososa/ping) template.
What is built and what comes next: [docs/PLAN.md](docs/PLAN.md).

```
browser / Android PWA ──▶ Cloudflare Access (only Joaquin) ──▶ Worker "guita" ──▶ D1 "guita"
                                                                 ├─ web/      static PWA (no Worker code runs)
                                                                 └─ /api/*    JSON API, re-checks the Access JWT
```

## Layout

| Path | What |
| --- | --- |
| `src/core/` | **Template code**, copied as-is into every system: Access JWT verification, audit log |
| `src/*.ts` | One file per subject: expenses, categories and cards, what the app learns, the dollar, the downloads |
| `src/app.ts` | Hono app: `/api/*` routes, `no-store`, Access middleware, static fallback |
| `src/index.ts` | Worker entry |
| `web/` | PWA: `index.html`, `app.js`, `views/` (one file per screen), `rules/` (the rules, shared with the Worker), `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/` |
| `migrations/` | D1 migrations (applied on every deploy) |
| `test/` | Vitest tests that run inside the Workers runtime with a real local D1 |

## Docs
Working rules: [AGENTS.md](AGENTS.md). Plan: [docs/PLAN.md](docs/PLAN.md). Architecture:
[docs/architecture.md](docs/architecture.md). ADRs: [docs/decisions/](docs/decisions/README.md). Specs:
[docs/specs/](docs/specs/). Contracts: [docs/contracts/](docs/contracts/) (API in OpenAPI, database in ODCS).

## Development

```sh
npm ci
npm run check        # typecheck + tests (required before every PR)
npm run test:e2e     # browser tests of the PWA (Playwright; PW_CHROME_PATH=<chrome> to use an installed Chrome)
npm run types        # regenerate worker-configuration.d.ts after changing wrangler.jsonc
npm run dev          # local server
```

`npm run dev` serves the PWA, but every `/api` call answers `500` locally because Access is not configured there.
That is on purpose (fail closed). The tests cover the API with locally signed tokens.

## Setup (once, in Joaquin's personal Cloudflare account)

1. **D1** (done 2026-12-28): Storage & databases → D1 → Create database, name `guita`. Its **Database ID** (not a
   secret) goes in
   `wrangler.jsonc`, through a PR.
2. **Team domain:** `joakososa.cloudflareaccess.com` (done; in `wrangler.jsonc` as `vars.TEAM_DOMAIN`).
3. **Access application** (done 2026-12-28; it goes first, so the domain is protected from the moment it exists): Zero Trust → Access →
   Applications → Add → Self-hosted, domain `guita.joakososa.dev`. Policy: Allow, include Emails = Joaquin's email.
   Session duration: 1 month. Copy the **Application Audience (AUD) tag**.
4. **Deploy on merge (Workers Builds):** Workers & Pages → Create → Import a repository → `joakososa/guita`.
   - Build command `npm run check`; deploy command `npm run deploy` (applies the D1 migrations, then deploys);
     production branch `main`.
   - **Enable Preview builds: off** (leave the Preview command as it is; it is not used). A Worker connected today
     gets Cloudflare's preview model: the Preview command must run `npx wrangler preview`, which needs a `previews`
     block and creates public preview URLs that bypass Access. GitHub CI already tests every branch; only `main` is
     deployed.
   - **API token** (Advanced settings): **Create new token**, one per system, so revoking it never breaks another
     one. Cloudflare creates it with the permissions the deploy needs, D1 Storage (edit) included, so the migrations
     apply. No Cloudflare token is stored in GitHub.
   - The first build creates the Worker. Until step 5 is done, `/api` answers 500 on purpose (fails closed).
5. **Worker secrets** (Workers & Pages → guita → Settings → Variables and Secrets, type *Secret*; the Worker exists
   after step 4): `POLICY_AUD` = the AUD tag, `ALLOWED_EMAIL` = Joaquin's email. Secrets are kept across deploys.
6. **Checklist after the first deploy:**
   - [ ] `https://guita.joakososa.dev` asks for the Access login, then opens.
   - [ ] Workers & Pages → guita → Settings → Domains & Routes: **workers.dev and Preview URLs disabled**.
   - [ ] `curl -i https://guita.joakososa.dev/api/expenses` without logging in does not return expenses.
   - [ ] Install on Android (Chrome menu → Add to home screen / Install app) and load an expense.
   - [ ] A row appears in `audit_log` for every write (D1 console: `SELECT * FROM audit_log ORDER BY id DESC`).

The MCP connector for Claude comes in row 22 of the plan; its setup is in the README of the template.
