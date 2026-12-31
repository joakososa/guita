# Tests: PWA (`PWA`)

Spec: `docs/specs/pwa.md` (PWA). File: `e2e/pwa.spec.ts` (Playwright, Chromium emulating a Pixel 7), run in CI on
every push against the test-only server `e2e/worker.ts`, which runs the real app and plays Cloudflare Access
(ADR-0011, Browser tests with Playwright in CI). Run locally with `npm run test:e2e`.

| Requirement | Test | What it proves |
| --- | --- | --- |
| PWA-01: installable on Android | `PWA-01 has what Chrome needs to offer installing it` | Manifest has name, `standalone`, 192/512 and maskable icons, every icon of the manifest, the tab and the iPhone exists and is an image, and the service worker registers |
| PWA-01: installable behind Access | `PWA-01 asks for the manifest with the session, so that Access lets the icons through` | The page asks for the manifest with cookies; without them Access answers with its login page and the phone gets neither the name nor the icon |
| PWA-02: last known expenses at once, then refresh | `PWA-02 shows what it last knew at once, then refreshes` | With the server's list held back, a reload still shows the expense saved on the device |
| PWA-03: refresh when coming back to the front | `PWA-03 refreshes when the app comes back to the front` | An expense loaded elsewhere appears when the app becomes visible again |
| PWA-04: new expense at once, marked until confirmed | `PWA-04 shows a new expense at once, marked until the server confirms` | The expense shows "sin enviar" while the server is held back, and the mark goes away after |
| PWA-05: offline expenses kept and sent later | `PWA-05, LOAD-07 keeps expenses loaded offline and sends them when back online` | Offline: expense marked and notice shown; reload offline still opens the app; back online it reaches the server |
| PWA-06: 409 shows the current expense | `PWA-06, MOV-04 refuses to overwrite an expense changed elsewhere and shows the current one` | Two devices change the same expense: the second is told and sees the first one's detail, nothing is overwritten |
| PWA-07: discarding needs two taps | `PWA-07 discarding needs two taps, with no browser dialogs` | One tap opens it and the second discards it, with "Deshacer" |
| PWA-08: expired session offers to log in again | `PWA-08 an expired session offers to log in again` | When API calls get the Access login redirect, the app shows "Tu sesión venció" and "Entrar de nuevo" |
| PWA-09: service worker never stores `/api/*` | `PWA-09 the app's own copy has every file it uses and no API responses` | A new file that is not in the list of `sw.js` fails this test, because the app would not open offline |
| PWA-10: Spanish, 360 px, dark mode | `PWA-10 is in Spanish, fits 320 px and 360 px and has a dark mode` | `lang="es"`, no horizontal scroll with a long expense, everything that is tapped measures 44 px or more, different background in dark mode |

## Still checked by hand, once, on the phone after the first deploy

| Requirement | How | Result |
| --- | --- | --- |
| PWA-01 (real prompt) | Chrome menu → "Instalar app"; open from the home screen: no address bar | Pending |
| PWA-08 (real login) | Zero Trust → revoke the session, touch the app, "Entrar de nuevo" → Access login → back in the app | Pending |
