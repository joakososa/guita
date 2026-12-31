// Sub-categories in what the screens show, and his list as text (docs/specs/categories.md). Given-When-Then.

import { describe, expect, it } from "vitest";
import { addUp, readList, tree } from "../web/rules/categories.js";

const one = (id: string, parentId: string | null = null) => ({ id, name: id, parentId });
const categories = [one("amigos", "salidas"), one("casa"), one("citas", "salidas"), one("salidas"), one("suelta", "archivada")];

describe("CAT-08 the totals", () => {
  it("CAT-08 a category adds up its own expenses and those of its sub-categories", () => {
    // Given $14.000 in Amigos, $30.000 in Citas, $1.000 straight in Salidas, $20.000 in Casa and one without a category
    const amounts = [
      { categoryId: "amigos", cents: 1_400_000 },
      { categoryId: "casa", cents: 2_000_000 },
      { categoryId: "citas", cents: 3_000_000 },
      { categoryId: "salidas", cents: 100_000 },
      { categoryId: null, cents: 50_000 },
    ];
    // When they are added up
    // Then there is one total per category, from more to less
    expect(addUp(amounts, categories)).toEqual([
      { categoryId: "salidas", cents: 4_500_000 },
      { categoryId: "casa", cents: 2_000_000 },
      { categoryId: null, cents: 50_000 },
    ]);
  });
});

describe("CAT-07 the order to show them", () => {
  it("CAT-07 each category comes with its sub-categories, and none is lost", () => {
    // Given his categories, one of them inside another one that is not in the list
    // When they are put in order
    // Then that one goes alone
    expect(tree(categories).map(({ category, inside }) => [category.id, ...inside.map(({ id }) => id)])).toEqual([["casa"], ["salidas", "amigos", "citas"], ["suelta"]]);
  });
});

describe("CAT-10 his list as text", () => {
  it("CAT-10 one category per line, with its sub-categories after the colon", () => {
    // Given a list as he writes it, with spaces, bullets, an empty line and a comma at the end
    const text = "Salidas: Citas, Amigos, Familia \n\n- Delivery\n  Casa:Alquiler,  Servicios,\nViajes:";
    // When it is read
    // Then each one is in its place
    expect(readList(text)).toEqual({
      problem: null,
      categories: [
        { name: "Salidas", inside: ["Citas", "Amigos", "Familia"] },
        { name: "Delivery", inside: [] },
        { name: "Casa", inside: ["Alquiler", "Servicios"] },
        { name: "Viajes", inside: [] },
      ],
    });
  });

  it.each([
    ["one that is repeated", "Salidas: Citas\nCasa: CITAS", "“CITAS” está dos veces."],
    ["one that is too long", `Casa: ${"x".repeat(41)}`, `“${"x".repeat(41)}” es muy larga: hasta 40 letras.`],
    ["sub-categories without a category", ": Citas", "Falta la categoría en “: Citas”."],
    ["nothing", " \n ", "Escribí una categoría por línea."],
  ])("CAT-10 with %s, it says what is wrong", (_, text, problem) => {
    // Given a list that cannot be used
    // When it is read
    // Then nothing is created
    expect(readList(text)).toEqual({ problem, categories: [] });
  });
});
