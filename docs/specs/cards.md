# Spec: His cards (`CARD`)

- Status: Approved by Joaquin (2026-12-31), delivery 1
- Decisions: ADR-0019 (A table of users, and every row has an owner)
- Tests: recorded in `docs/tests/cards.md`

To recognise "tarjeta del Ciudad" in a phrase (PHR-07, the payment method), the app has to know which cards he has. The
names stay only in the app, never in the repo.

| Id | Requirement |
| --- | --- |
| CARD-01 | In **Más** he has the list of his cards. He can add one, change its name or archive it: an archived card is no longer recognised nor offered when loading, and its expenses keep it. |

Its closing day, its due day and whose card it is: CRED-02 and CRED-12, in [`credit.md`](credit.md).
