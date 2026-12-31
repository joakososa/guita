// Words almost anybody files under the same category (PHR-09). They only count if he has a category with that name.

/** @type {Record<string, string>} normalised category name → words */
const WORDS_BY_CATEGORY = {
  super: "supermercado almacen despensa chino carniceria",
  feria: "verduleria verdura verduras fruta frutas",
  "comida pedida": "pizza pizzas empanadas hamburguesa hamburguesas sushi delivery pedidosya rappi",
  salidas: "cine teatro recital bar boliche",
  transporte: "uber cabify didi taxi remis colectivo subte tren sube nafta peaje",
  salud: "farmacia medico medica dentista psicologo psicologa remedios",
  ropa: "zapatillas remera pantalon campera zapatos",
  regalos: "regalo",
  suscripciones: "suscripcion gimnasio netflix spotify",
  casa: "alquiler expensas luz gas agua internet",
};

/** @type {Map<string, string>} word → normalised category name */
export const COMMON_WORDS = new Map(
  Object.entries(WORDS_BY_CATEGORY).flatMap(([category, words]) =>
    words.split(" ").map((word) => /** @type {[string, string]} */ ([word, category])),
  ),
);
