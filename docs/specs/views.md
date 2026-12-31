# Spec: What he sees in Mes and Vence (`VIEW`)

- Status: Approved by Joaquin (2026-12-31): delivery 2, and VIEW-05 and VIEW-09, which come with delivery 3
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
| VIEW-05 | **Vence** shows the payments of the month by date. He can mark one as made, and undo it. Example, with the card of [`credit.md`](credit.md) and a rent: in February, the card Azul on the 5th, $30.000; the rent on the 10th, $300.000; and US$ 10 on the 28th, $15.000. In total, $345.000. |
| VIEW-09 | If the date passed and he did not mark it, it is seen as "vencido". If the statement has not closed yet, it says when it closes, because it can still grow. |
