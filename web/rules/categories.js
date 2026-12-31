// Categories and their sub-categories (CAT-07, CAT-08), and his list as text (CAT-10). Pure functions (ADR-0016).

import { normalize } from "./learned.js";

const NAME_MAX = 40;

/**
 * @typedef {{ id: string, name: string, parentId?: string | null }} Category
 * @typedef {{ categoryId: string | null, cents: number }} Amount
 */

/**
 * Each category with its sub-categories, in the order they come.
 * @template {Category} T
 * @param {T[]} categories
 * @returns {{ category: T, inside: T[] }[]}
 */
export function tree(categories) {
  const ids = new Set(categories.map(({ id }) => id));
  return categories
    .filter(({ parentId }) => !parentId || !ids.has(parentId))
    .map((category) => ({ category, inside: categories.filter(({ parentId }) => parentId === category.id) }));
}

/** What was spent in each category, with its sub-categories, from more to less. @param {Amount[]} amounts @param {Category[]} categories */
export function addUp(amounts, categories) {
  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
  /** @type {Map<string | null, number>} */
  const totals = new Map();
  for (const { categoryId, cents } of amounts) {
    const top = parents.get(categoryId ?? "") ?? categoryId;
    totals.set(top, (totals.get(top) ?? 0) + cents);
  }
  return [...totals].map(([categoryId, cents]) => ({ categoryId, cents })).sort((a, b) => b.cents - a.cents);
}

/**
 * "Salidas: Citas, Amigos", one category per line. If something is wrong, only the problem.
 * @param {string} text
 * @returns {{ problem: string | null, categories: { name: string, inside: string[] }[] }}
 */
export function readList(text) {
  const wrong = (/** @type {string} */ problem) => ({ problem, categories: [] });
  const categories = [];
  const seen = new Set();
  for (const line of text.split("\n").map((one) => one.replace(/^\s*[-*•]/, "").trim())) {
    if (!line) continue;
    const [first = "", ...rest] = line.split(":");
    const name = first.trim();
    const inside = rest.join(":").split(/[,;]/).map((one) => one.trim()).filter((one) => normalize(one));
    if (!normalize(name)) return wrong(`Falta la categoría en “${line}”.`);
    for (const one of [name, ...inside]) {
      if (one.length > NAME_MAX) return wrong(`“${one}” es muy larga: hasta ${NAME_MAX} letras.`);
      if (seen.has(normalize(one))) return wrong(`“${one}” está dos veces.`);
      seen.add(normalize(one));
    }
    categories.push({ name, inside });
  }
  return categories.length ? { problem: null, categories } : wrong("Escribí una categoría por línea.");
}
