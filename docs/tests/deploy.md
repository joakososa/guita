# Tests: deploy configuration (`wrangler.jsonc`)

Not tied to a spec: they check what the ADRs decide about where this repo deploys.

| Decision | File | Test | What it proves |
| --- | --- | --- | --- |
| ADR-0002 (One repo per system, `ping` as template) | `test/deploy-config.test.ts` | ADR-0002 the Worker, its address and its database are guita's, never ping's | A deploy of this repo cannot touch `ping`, and its database is a real one, not the placeholder of zeros |
| ADR-0008 (Deploy on merge with Workers Builds) | `test/deploy-config.test.ts` | ADR-0008 workers.dev and preview URLs, which would bypass Access, are off | The only address is the one behind the login |
