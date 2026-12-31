# guita

Joaquin's personal finance app: load an expense with a phrase, build the month's budget, and see what is left, what is
due and whether a purchase is a good idea. Created from the [`ping`](https://github.com/joakososa/ping) template; until
the first delivery is built it still has the template's notes example (see [docs/PLAN.md](docs/PLAN.md)).

```
browser / Android PWA ──▶ Cloudflare Access (only Joaquin) ──▶ Worker "guita" ──▶ D1 "guita"
                                                                 ├─ web/      static PWA (no Worker code runs)
                                                                 ├─ /api/*    JSON API, re-checks the Access JWT
                                                                 └─ /mcp      MCP connector for Claude
```

## Layout

| Path | What |
| --- | --- |
| `src/core/` | **Template code**, copied as-is into every system: Access JWT verification, audit log |
| `src/notes.ts` | Data access for this system (shared by the API and the MCP tools) |
| `src/mcp.ts` | MCP connector: stateless `POST /mcp`, tools `guita_list_notes` and `guita_add_note` (ADR-0013) |
| `src/app.ts` | Hono app: `/api/*` and `/mcp` routes, `no-store`, Access middleware, static fallback |
| `src/index.ts` | Worker entry |
| `web/` | PWA: `index.html`, `app.js`, `styles.css`, `manifest.webmanifest`, `sw.js`, `icons/` |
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
   - [ ] `curl -i https://guita.joakososa.dev/api/notes` without logging in does not return notes.
   - [ ] Install on Android (Chrome menu → Add to home screen / Install app) and add a note.
   - [ ] A row appears in `audit_log` for every write (D1 console: `SELECT * FROM audit_log ORDER BY id DESC`).
7. **MCP connector for Claude** (ADR-0013, MCP connector authenticated by Access Managed OAuth):
   - Zero Trust → Access controls → Applications → `guita` → Edit → **Advanced settings** → turn on **Managed OAuth**
     (beta). Allowed redirect URIs: `https://claude.ai/api/mcp/auth_callback` and
     `https://claude.com/api/mcp/auth_callback`. Access token lifetime 15 minutes; grant session duration 30 days.
     Localhost and loopback clients off. **Save** (the button is at the bottom of the page).
   - If the zone has Bot Fight Mode, "Block AI bots" or WAF rules, make sure they do not block `guita.joakososa.dev/mcp`.
   - In Claude (web): Settings → Connectors → Add custom connector → `https://guita.joakososa.dev/mcp` → Connect →
     Access login. Then run the hand checks at the end of `docs/specs/mcp.md`.
