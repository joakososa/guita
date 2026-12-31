# Spec: PWA (`PWA`)

- Status: Approved by Joaquin (2026-12-31), delivery 1
- Rewritten as functional requirements on 2026-12-14 (ADR-0015, Implementation details out of the specs); the
  behavior did not change. On 2026-12-31 the notes of the template became the expenses of Guita
- Implements: ADR-0007 (Idempotent creation with client-generated ids), ADR-0009 (PWA freshness: refresh on open
  and focus, cached shell)
- Verification: browser tests in `e2e/pwa.spec.ts` (ADR-0011, Browser tests with Playwright in CI), recorded in
  `docs/tests/pwa.md`; two items also checked once on the phone (below).

## Requirements

| Id | Requirement |
| --- | --- |
| PWA-01 | **Installable on Android.** Chrome offers "Install app" for the site; once installed, Guita has its own icon on the home screen and opens full screen, like a native app, without Chrome's address bar. |
| PWA-02 | On open, the expenses seen last time appear at once (saved on the device), and then the list is refreshed from the server. |
| PWA-03 | The list is refreshed every time the app comes back to the front, and when the connection returns. |
| PWA-04 | A new expense appears immediately, marked "sin enviar" (LOAD-07, the ones loaded without connection) until the server confirms it. |
| PWA-05 | Without connection, new expenses are kept on the device and sent when the connection returns, with a notice saying so. Reloading without connection still opens the app with the ones not sent yet. |
| PWA-06 | Changing and discarding are based on the expense as the app last read it. If it changed meanwhile, the app says so and shows the current version. |
| PWA-07 | Discarding needs two taps: he opens the expense and touches "Descartar" (no browser pop-up dialogs). |
| PWA-08 | When the Access session expires, the app says so and offers "Entrar de nuevo", which goes through the Access login. |
| PWA-09 | To open without connection, the app keeps a copy of itself (screens, styles, icons), never of the data the server returns. The only expenses kept on the device are the ones the app keeps on purpose (PWA-02, PWA-05). |
| PWA-10 | The UI is in Spanish, readable in light and dark mode, and usable at 360 px width. |

## Who checks what

- **CI, on every push:** all requirements, with Playwright against a test-only server that plays Cloudflare
  Access (ADR-0011).
- **Joaquin, once after the first deploy, on the phone (about 5 minutes):** what a headless browser cannot prove:
  the real "Install app" prompt and opening from the home screen (PWA-01), and the real Access login after a
  session expires (PWA-08).
