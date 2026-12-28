# Spec: Loading an expense (`LOAD`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0007 (Idempotent creation with client-generated ids), ADR-0009 (PWA freshness: refresh on open and
  focus, cached shell), ADR-0016 (Money rules in one module shared by the phone and the server)
- Tests: recorded in `docs/tests/loading.md` (with the code)

The first screen. It has to take less effort than opening a spreadsheet, or he stops using it.

| Id | Requirement |
| --- | --- |
| LOAD-01 | He loads an expense with one phrase, dictated with the keyboard's microphone or typed, and sees apart the amount, currency, detail, category, date, payment method and instalments. |
| LOAD-02 | He can correct each datum before saving, the currency included. If he then edits the phrase, his corrections stay, except the amount, which is read again. Example: he says "14 mil pollo", changes the category to Amigos and edits the phrase to "15 mil pollo": the amount becomes $15.000 and the category is still Amigos. |
| LOAD-03 | Saving keeps all the data, the original phrase, and the date and time it was loaded. |
| LOAD-04 | If the amount, the detail or the category is missing, it is saved anyway in **A completar**, with the phrase and the date. |
| LOAD-05 | Opening one to complete shows its phrase and what was understood. Once saved complete, it leaves that list. It can also be discarded. |
| LOAD-06 | After saving he can undo: the expense does not stay and the phrase comes back to be corrected. |
| LOAD-07 | Without connection, the expense stays on the phone marked "sin enviar" and is sent by itself when the connection returns. It is never duplicated. |
| LOAD-08 | A card purchase keeps which card and how many instalments. Until delivery 3 it is only recorded; from then on it counts in the months it is paid. |
| LOAD-09 | **Cargar** shows today's expenses and the ones to complete. |
