# Design rules

What every screen of Guita respects. They come from prototype v3, approved by Joaquin on 2026-12-24. The UI text is in
Spanish (ADR-0010, English names in code, API and database).

## Principles
1. **Colour identifies categories.** Everything else is black, white and grey. Red, green and yellow are only for warnings,
   and always with a text that says the same.
2. **The bar is the centrepiece.** Striped is what the card already took, solid is what was paid, red is what went over.
   A line marks where the spending should be by today.
3. **Loading comes first.** The app opens on **Cargar**, with the phrase as the largest thing on the screen.
4. **A number always says where it comes from:** what is included, which rate, which month.
5. **Anything can be undone** on the same screen, with no browser pop-up dialogs.

## Measures
- One column, up to 480 px, and everything fits at 320 px with no sideways scroll, also with larger text.
- What is tapped measures at least 44 px, and the five tabs are at the bottom, within reach of the thumb: Cargar, Días, Mes,
  Vence and ¿Lo compro? A tab appears when its delivery arrives. The rest is in **Más**.
- Light and dark, following the phone. Text has a contrast of at least 4.5:1 in both.
- Figures all have the same width, so that columns line up.

## Type and colour
- **Archivo**, included in the app (it is not requested from another site). Headings at weight 800, slightly wide.

| Use | Light | Dark |
| --- | --- | --- |
| Background | `#ffffff` | `#0e0f10` |
| Soft surface | `#f1f2f3` | `#1c1e20` |
| Text | `#111315` | `#f0f1f2` |
| Secondary text | `#5b6066` | `#a4a9af` |
| Notice (text on background) | `#7d4600` on `#ffecc7` | `#f3bb62` on `#3a2b0d` |
| Problem (text on background) | `#b8141d` on `#ffe1df` | `#ff9a94` on `#431917` |
| Good (text on background) | `#11633a` on `#d8f3e2` | `#8bd6a9` on `#123120` |
| Over budget, in the bar | `#e0262e` | `#e0262e` |

- Each category has its colour, chosen by the app and changeable (CAT-03). It goes in a dot or in the bar, never as text,
  and always next to the category's name.

## Not used
Rows of identical cards, gradients, decorative shadows, emojis as icons, purple by default.
