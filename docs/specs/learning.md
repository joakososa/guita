# Spec: What the app learns (`LRN`)

- Status: Approved by Joaquin (2026-12-28), delivery 1
- Decisions: ADR-0021 (What the app learns: one row per phrase and per word)
- Tests: recorded in `docs/tests/learning.md` (with the code)

The first time he loads "verdulería de la esquina" he chooses the category; the next time it comes by itself. There is no
AI: the app remembers what he chose.

| Id | Requirement |
| --- | --- |
| LRN-01 | When he chooses or corrects the category of an expense, the app remembers it for the next time and shows it as "aprendida". |
| LRN-02 | It looks first for the whole detail and then for each word. A word that ended in two different categories is no longer used alone. Example: "pollo con papas" in Amigos and "pollo al horno" in Súper: "pollo" alone is not enough and the app asks, but "pollo con papas" still goes to Amigos. |
| LRN-03 | If he corrects something already learned, the last one counts. |
| LRN-04 | He can see everything learned and make the app forget each thing. |
