# Spec: What he sees in Mes (`VIEW`)

- Status: Approved by Joaquin (2026-12-31), delivery 2
- Decisions: ADR-0018 (Totals and instalments are computed; dated values hold from a month on)
- Tests: recorded in `docs/tests/views.md` (with the code)

The numbers missing here belong to later deliveries: they keep the id they had when they were agreed.

| Id | Requirement |
| --- | --- |
| VIEW-04 | **Presupuesto**: each category with its bar, how much is left and where it should be today. Tapping it shows its sub-categories and its expenses. |
| VIEW-06 | **Dónde gasto más**: the categories ordered by what was spent, compared with the previous month, with their sub-categories and their individual expenses. Deuda and the savings do not count. |
| VIEW-02 | **Desviaciones**: the sub-categories he went over, what was spent without an estimate, and the estimates he adjusted, with their reason. |
| VIEW-07 | He can see past months. If he corrects an expense of a past month, its numbers are updated. |
| VIEW-08 | **Días** shows his months, from one payday to the next, instead of the calendar month (it replaces the last part of DAY-05). |
