// Reading a phrase (docs/specs/phrase.md, ADR-0016, ADR-0021). Given-When-Then. Every phrase, person and place is invented.

import { describe, expect, it } from "vitest";
import { normalize } from "../web/rules/learned.js";
import { readPhrase, type Context } from "../web/rules/phrase.js";

const category = (id: string, name: string, role?: "debt") => ({ id, name, ...(role && { role }) });

/** Friday, 2027-01-15. Two cards, one learned phrase and some learned words. */
const context: Context = {
  today: "2027-01-15",
  categories: [
    category("food", "Súper"),
    category("market", "Feria"),
    category("takeaway", "Comida pedida"),
    category("friends", "Amigos"),
    category("home", "Casa"),
    category("transport", "Transporte"),
    category("health", "Salud"),
    category("clothes", "Ropa"),
    category("debt", "Deuda", "debt"),
  ],
  cards: [
    { id: "card-mp", name: "Tarjeta Mercado Pago" },
    { id: "card-ciudad", name: "Tarjeta del Ciudad" },
  ],
  learned: {
    phrases: { "almacen don pepe": "food", "pollo con papas": "friends" },
    words: { pepe: "food", papas: "friends", raqueta: "clothes", kiosco: "gone" },
  },
};

const read = (phrase: string, changes: Partial<Context> = {}) => readPhrase(phrase, { ...context, ...changes });
const pesos = (phrase: string) => {
  const { amount } = read(phrase);
  return amount && amount.currency === "ARS" ? amount.cents / 100 : amount;
};

describe("PHR-01 the amount is understood as he says it", () => {
  it.each([
    ["14 mil pollo", 14_000],
    ["14.000 pollo", 14_000],
    ["14,000 pollo", 14_000],
    ["14000 pollo", 14_000],
    ["14 000 pollo", 14_000],
    ["14mil pollo", 14_000],
    ["$14.000 pollo", 14_000],
    ["$ 14000 pollo", 14_000],
    ["pollo $14.000.", 14_000],
    ["catorce mil pollo", 14_000],
    ["Catorce mil pesos de pollo", 14_000],
    ["3 mil 500 pollo", 3_500],
    ["tres mil quinientos pollo", 3_500],
    ["mil quinientos pollo", 1_500],
    ["treinta y cinco mil pollo", 35_000],
    ["ciento veinte mil pollo", 120_000],
    ["veintidós mil doscientos cincuenta y tres pollo", 22_253],
    ["40 lucas pollo", 40_000],
    ["una luca pollo", 1_000],
    ["1,5 millones auto", 1_500_000],
    ["un millón doscientos mil auto", 1_200_000],
    ["2 millones 300 mil auto", 2_300_000],
    ["un millón y medio auto", 1_500_000],
    ["medio millón auto", 500_000],
    ["14 mil y medio pollo", 14_500],
    ["35 con 50 pesos caramelos", 35.5],
    ["medio kilo de pan 3 mil", 3_000],
    ["1.234.567 auto", 1_234_567],
    ["1.234,56 pollo", 1_234.56],
    ["35,50 caramelos", 35.5],
    ["quinientos pesos caramelos", 500],
  ])("PHR-01 %s", (phrase, expected) => {
    // Given a phrase with the amount said in one of his ways
    // When it is read
    // Then the amount is exact, in cents
    expect(pesos(phrase)).toBe(expected);
  });

  it("PHR-01 every way of writing the same amount reads the same", () => {
    // Given many round amounts, each one written in five ways
    for (let thousands = 1; thousands <= 999; thousands += 7) {
      const plain = thousands * 1000;
      const dots = plain.toLocaleString("es-AR");
      const ways = [`${thousands} mil`, dots, dots.replace(".", ","), `$${dots}`, `${plain} pesos`];
      // When each one is read inside a phrase
      // Then all give the same number
      for (const way of ways) expect(pesos(`compré pan ${way}`), way).toBe(plain);
    }
  });

  it("PHR-01 a person called Lucas is not an amount", () => {
    // Given a phrase that names Lucas
    // When it is read
    const result = read("cena con Lucas 14 mil");
    // Then the amount is the one said, and Lucas stays in the detail
    expect(result.amount).toEqual({ cents: 1_400_000, currency: "ARS" });
    expect(result.detail).toBe("Cena con Lucas");
  });

  it("PHR-01 without an amount, it is missing", () => {
    // Given a phrase with no number
    // When it is read
    const result = read("lo de la farmacia, después veo");
    // Then no amount is made up
    expect(result.amount).toBeNull();
    expect(result.missing).toContain("amount");
  });
});

describe("PHR-02, PHR-03 a bare number", () => {
  it.each([
    ["14 pollo", 14_000],
    ["pollo 9", 9_000],
    ["14,5 pollo", 14_500],
    ["99 pollo", 99_000],
  ])("PHR-02 under 100 it is taken in thousands: %s", (phrase, expected) => {
    // Given a number under 100 with nothing that says what it is
    // When it is read
    // Then it is thousands
    expect(pesos(phrase)).toBe(expected);
  });

  it.each([
    ["$14 caramelo", 14],
    ["14 pesos caramelo", 14],
  ])("PHR-02 it is not taken in thousands when he says pesos: %s", (phrase, expected) => {
    // Given a small number marked as pesos
    // When it is read
    // Then it is what he said
    expect(pesos(phrase)).toBe(expected);
  });

  it.each([
    ["100 caramelos", 100],
    ["999 caramelos", 999],
    ["9500 caramelos", 9_500],
  ])("PHR-03 from 100 on it is taken as it is: %s", (phrase, expected) => {
    // Given a bare number of 100 or more
    // When it is read
    const result = read(phrase);
    // Then it is that number, and the app asks nothing about it
    expect(result.amount).toEqual({ cents: expected * 100, currency: "ARS" });
    expect(result.missing).not.toContain("amount");
  });
});

describe("PHR-04 several numbers", () => {
  it.each([
    ["2 cafés 9 mil", 9_000, "2 cafés"],
    ["9 mil 2 cafés", 9_000, "2 cafés"],
    ["500 gramos de jamón $4.200", 4_200, "500 gramos de jamón"],
    ["2 cafés 9500", 9_500, "2 cafés"],
    ["12 huevos 300 pesos", 300, "12 huevos"],
    ["dos cafés 9 mil", 9_000, "Dos cafés"],
  ])("PHR-04 %s", (phrase, expected, detail) => {
    // Given a phrase with a quantity and an amount
    // When it is read
    const result = read(phrase);
    // Then the amount is the marked one, or else the largest, and the other stays in the detail
    expect(result.amount?.cents).toBe(expected * 100);
    expect(result.detail).toBe(detail);
  });
});

describe("PHR-05 the currency", () => {
  it.each([
    ["curso 20 dólares", 20],
    ["curso 20 dolares", 20],
    ["curso 20 usd", 20],
    ["curso USD 20", 20],
    ["curso u$d 20", 20],
    ["curso u$d20", 20],
    ["curso us$ 20", 20],
    ["curso 20 verdes", 20],
    ["curso 20 en dólares", 20],
    ["curso 12,99 dólares", 12.99],
    ["curso 12 con 99 dólares", 12.99],
    ["curso 12 dólares con 99", 12.99],
    ["curso veinte dólares", 20],
    ["curso mil dólares", 1_000],
  ])("PHR-05 %s", (phrase, expected) => {
    // Given an amount said in dollars
    // When it is read
    const result = read(phrase);
    // Then it is in dollars, as he said it, and the currency is not left in the detail
    expect(result.amount).toEqual({ cents: Math.round(expected * 100), currency: "USD" });
    expect(result.detail).toBe("Curso");
  });

  it("PHR-05 green things are not dollars", () => {
    // Given "verdes" as a colour
    // When it is read
    const result = read("porotos verdes 3 mil");
    // Then it is in pesos
    expect(result.amount).toEqual({ cents: 300_000, currency: "ARS" });
    expect(result.detail).toBe("Porotos verdes");
  });
});

describe("PHR-06 the date", () => {
  it.each([
    ["14 mil pollo", "2027-01-15"],
    ["hoy 14 mil pollo", "2027-01-15"],
    ["ayer 14 mil pollo", "2027-01-14"],
    ["14 mil pollo anteayer", "2027-01-13"],
    ["14 mil pollo antes de ayer", "2027-01-13"],
    ["el 5 14 mil pollo", "2027-01-05"],
    ["14 mil pollo el día 5", "2027-01-05"],
    ["14 mil pollo el 15", "2027-01-15"],
    ["14 mil pollo el 28", "2026-12-28"],
    ["14 mil pollo 5/12", "2026-12-05"],
    ["14 mil pollo el 5/1", "2027-01-05"],
    ["14 mil pollo el 5 de diciembre", "2026-12-05"],
    ["14 mil pollo 5 de enero", "2027-01-05"],
    ["14 mil pollo el lunes", "2027-01-11"],
    ["pollo del lunes 14 mil", "2027-01-11"],
    ["pollo del 5 14 mil", "2027-01-05"],
    ["14 mil pollo el sábado", "2027-01-09"],
    ["14 mil pollo el viernes", "2027-01-08"],
  ])("PHR-06 %s", (phrase, date) => {
    // Given today is Friday, 2027-01-15
    // When the phrase is read
    const result = read(phrase);
    // Then the date is the last one that fits, never in the future, and it is not left in the detail
    expect(result.date).toBe(date);
    expect(result.detail).toBe("Pollo");
    expect(result.amount?.cents).toBe(1_400_000);
  });

  it("PHR-06 a day the previous month does not have goes to the last month that has it", () => {
    // Given March 5, and February without a 30th
    // When he says "el 30"
    // Then it is January 30
    expect(read("14 mil pollo el 30", { today: "2027-03-05" }).date).toBe("2027-01-30");
    // And February 29 is the one of the last leap year
    expect(read("14 mil pollo 29/2", { today: "2027-03-05" }).date).toBe("2024-02-29");
  });

  it("PHR-06 half a kilo is not a date", () => {
    // Given a fraction followed by a measure
    // When it is read
    const result = read("1/2 kilo de helado 8 mil");
    // Then the date is today
    expect(result).toMatchObject({ date: "2027-01-15", detail: "1/2 kilo de helado" });
  });

  it("PHR-06 no day of the year gives a date in the future", () => {
    // Given any day and month said on any of several days
    for (const today of ["2027-01-01", "2027-02-28", "2028-02-29", "2027-12-31"]) {
      for (let day = 1; day <= 31; day++) {
        for (const said of [`el ${day}`, `${day}/2`, `${day}/12`]) {
          // When it is read
          const { date } = read(`14 mil pollo ${said}`, { today });
          // Then it is a real date and not later than today
          expect(date <= today, `${said} on ${today} gave ${date}`).toBe(true);
          expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
        }
      }
    }
  });
});

describe("PHR-07 the payment method", () => {
  const account = { method: "account" };
  const cash = { method: "cash" };
  const card = (cardId: string) => ({ method: "card", cardId });

  it.each([
    ["14 mil pollo", account],
    ["14 mil pollo con mercado pago", account],
    ["14 mil pollo por transferencia", account],
    ["14 mil pollo en efectivo", cash],
    ["14 mil pollo efectivo", cash],
    ["14 mil pollo tarjeta mercado pago", card("card-mp")],
    ["14 mil pollo con la tarjeta de Mercado Pago", card("card-mp")],
    ["14 mil pollo con la tarjeta de mercadopago", card("card-mp")],
    ["14 mil pollo tarjeta ciudad", card("card-ciudad")],
    ["14 mil pollo con la tarjeta del banco Ciudad", card("card-ciudad")],
    ["14 mil pollo con la del Ciudad", card("card-ciudad")],
  ])("PHR-07 %s", (phrase, payment) => {
    // Given his two cards
    // When the phrase is read
    const result = read(phrase);
    // Then the method is the one he named, or the account, and it is not left in the detail
    expect(result.payment).toEqual(payment);
    expect(result.detail).toBe("Pollo");
  });

  it("PHR-07 a word that is also a card's name does not choose the card by itself", () => {
    // Given "ciudad" used as a place, and a transport card that is not his credit card
    // When both are read
    // Then the method is the account and the words stay
    expect(read("paseo por la ciudad 9 mil")).toMatchObject({ payment: account, detail: "Paseo por la ciudad" });
    expect(read("carga de la tarjeta del subte 9 mil")).toMatchObject({ payment: account, detail: "Carga de la tarjeta del subte" });
  });
});

describe("PHR-08 instalments", () => {
  it.each([
    ["zapatillas 90 mil en 3 cuotas con la tarjeta del ciudad", 3],
    ["zapatillas 90 mil tarjeta ciudad tres cuotas", 3],
    ["zapatillas 12 cuotas 90 mil tarjeta ciudad", 12],
    ["zapatillas 90 mil tarjeta ciudad", 1],
    ["zapatillas 90 mil tarjeta ciudad en 1 cuota", 1],
  ])("PHR-08 %s", (phrase, installments) => {
    // Given a card purchase
    // When it is read
    const result = read(phrase);
    // Then the instalments are understood and nothing has to be asked about the card
    expect(result).toMatchObject({ installments, payment: { method: "card", cardId: "card-ciudad" }, detail: "Zapatillas" });
    expect(result.amount?.cents).toBe(9_000_000);
    expect(result.missing).not.toContain("card");
  });

  it.each(["zapatillas 90 mil en 3 cuotas", "zapatillas 90 mil con tarjeta", "zapatillas 90 mil con la tarjeta de crédito"])(
    "PHR-08 without saying which card, the app asks: %s",
    (phrase) => {
      // Given a card purchase that does not name the card
      // When it is read
      const result = read(phrase);
      // Then the card is missing, and none is chosen for him
      expect(result.payment).toEqual({ method: "card", cardId: null });
      expect(result.missing).toContain("card");
    },
  );
});

describe("PHR-09 the category", () => {
  it.each([
    ["14 mil, pollo con papas, amigos", "friends", "named", "Pollo con papas"],
    ["14 mil raqueta amigos", "friends", "named", "Raqueta"],
    ["categoría casa, pizza 14 mil", "home", "named", "Pizza"],
    ["14 mil pizza categoria casa", "home", "named", "Pizza"],
    ["super 14 mil", "food", "named", "Super"],
    ["14 mil comida pedida", "takeaway", "named", "Comida pedida"],
    ["almacén Don Pepe 14 mil", "food", "learned", "Almacén Don Pepe"],
    ["lo de pepe 14 mil", "food", "learned", "Lo de pepe"],
    ["raqueta 14 mil", "clothes", "learned", "Raqueta"],
    ["uber 14 mil", null, null, "Uber"],
    ["cena con amigos 14 mil", "friends", "named", "Cena con amigos"],
  ])("PHR-09 %s", (phrase, categoryId, from, detail) => {
    // Given his categories and what the app learned
    // When the phrase is read
    // Then the one he names wins, then the learned one; no word is his from the start
    expect(read(phrase)).toMatchObject({ categoryId, categoryFrom: from, detail });
  });

  it("PHR-09 if nothing matches, the app asks for it", () => {
    // Given a detail never seen
    // When it is read
    const result = read("14 mil cachivache");
    // Then the category is missing
    expect(result).toMatchObject({ categoryId: null, categoryFrom: null, missing: ["category"] });
  });

  it("PHR-09 learned words that point to different categories do not decide", () => {
    // Given two learned words, each one in its category
    // When both come in the same phrase
    // Then the app asks
    expect(read("papas y raqueta 14 mil").categoryId).toBeNull();
  });

  it("PHR-09 a category he no longer has is never proposed", () => {
    // Given a learned word whose category is archived
    // When it is read
    // Then the app asks
    expect(read("kiosco 14 mil").categoryId).toBeNull();
  });
});

describe("PHR-09, CAT-07, CAT-09 sub-categories and key words", () => {
  const inside = (id: string, name: string, parentId: string, ...keywords: string[]) => ({ ...category(id, name), parentId, keywords });
  const categories = [
    category("outings", "Salidas"),
    inside("friends", "Amigos", "outings"),
    inside("dates", "Citas", "outings", "Pepi", "Luna Park"),
    category("groceries", "Alimentos"),
    inside("food", "Súper", "groceries"),
    inside("chicken", "Pollo", "groceries"),
    inside("butcher", "Carnicería", "groceries"),
    { ...category("gifts", "Regalos"), keywords: ["cumpleaños"] },
    category("transport", "Transporte"),
  ];
  const learned = { phrases: { "regalo para pepi": "gifts" }, words: { cena: "friends" } };

  it.each([
    ["14 mil pollo con papas, amigos", "friends", "named", "Pollo con papas"],
    ["14 mil pollo", "chicken", "named", "Pollo"],
    ["14 mil pizza, salidas", "outings", "named", "Pizza"],
    ["14 mil pizza, salidas, amigos", "friends", "named", "Pizza"],
    ["14 mil pizza, amigos, salidas", "friends", "named", "Pizza"],
    ["30 mil cena con Pepi", "dates", "keyword", "Cena con Pepi"],
    ["30 mil cena con PEPÍ, amigos", "friends", "named", "Cena con PEPÍ"],
    ["regalo para Pepi 20 mil", "gifts", "learned", "Regalo para Pepi"],
    ["recital en el luna park 40 mil", "dates", "keyword", "Recital en el luna park"],
    ["taxi a lo de Pepi 5 mil", "dates", "keyword", "Taxi a lo de Pepi"],
    ["cena 14 mil", "friends", "learned", "Cena"],
    ["taxi 5 mil", null, null, "Taxi"],
    ["carnicería del barrio 9 mil", "butcher", "named", "Carnicería del barrio"],
    ["pepino 2 mil", null, null, "Pepino"],
  ])("PHR-09 %s", (phrase, categoryId, from, detail) => {
    // Given categories with sub-categories, two of them with key words, and what the app learned
    // When the phrase is read
    // Then the order is: named, whole phrase learned, key word, loose word learned
    expect(read(phrase, { categories, learned })).toMatchObject({ categoryId, categoryFrom: from, detail });
  });

  it("CAT-09 with key words of two categories, the app asks", () => {
    // Given one key word in Citas and another one in Regalos
    // When both come in the same phrase
    // Then none of them decides
    expect(read("cena de cumpleaños de Pepi 30 mil", { categories, learned })).toMatchObject({ categoryId: null, missing: ["category"] });
  });
});

describe("PHR-10 the detail", () => {
  it.each([
    ["gasté 14 mil en pollo", "Pollo"],
    ["Compré pollo 14 mil", "Pollo"],
    ["pague 14 mil de pollo", "Pollo"],
    ["ayer gasté 14 mil en pollo", "Pollo"],
    ["la pizza de ayer 14 mil", "La pizza"],
    ["pollo 14 mil con papas", "Pollo con papas"],
    ["14 mil, pollo, con papas", "Pollo, con papas"],
    ["ñoquis 14 mil", "Ñoquis"],
  ])("PHR-10 %s", (phrase, detail) => {
    // Given a phrase with more than the detail
    // When it is read
    // Then the detail is what is left
    expect(read(phrase).detail).toBe(detail);
  });

  it("PHR-10 with only an amount, the detail is missing", () => {
    // Given just a number
    // When it is read
    // Then the detail and the category are asked for
    expect(read("14 mil")).toMatchObject({ detail: "", missing: ["detail", "category"] });
  });
});

describe("PHR-11 it is read while he types, without connection", () => {
  it("PHR-11 any half-written phrase can be read", () => {
    // Given a phrase cut at every letter, and some odd texts
    const phrase = "Ayer gasté $14.000 en 2 pollos con papas, en 3 cuotas con la tarjeta del Ciudad, amigos";
    const cuts = Array.from(phrase, (_, i) => phrase.slice(0, i));
    for (const text of [...cuts, "", "   ", "$", ",,,", "...", "el", "en cuotas", "u$d", "🙂 14 mil", "999999999999999999999"]) {
      // When it is read
      const result = read(text);
      // Then there is always an answer, with a valid amount or none
      expect(result.amount === null || Number.isSafeInteger(result.amount.cents), text).toBe(true);
      expect(result.installments, text).toBeGreaterThanOrEqual(1);
    }
  });

  it("PHR-11 reading is immediate even with everything he could learn in ten years (ADR-0021)", () => {
    // Given 90,000 learned rows
    const phrases: Record<string, string> = {};
    const words: Record<string, string> = {};
    for (let i = 0; i < 18_000; i++) phrases[`frase inventada ${i}`] = "food";
    for (let i = 0; i < 72_000; i++) words[`palabra${i}`] = "food";
    const learned = { phrases, words };
    // When 200 phrases are read
    const results = Array.from({ length: 200 }, (_, i) => read(`palabra${i * 7} 14 mil`, { learned }));
    // Then each one finds its word (the test's time limit fails it if it walks the whole table)
    expect(results.every((r) => r.categoryId === "food")).toBe(true);
  }, 2_000);
});

describe("PHR-12 lending and owing, until delivery 4", () => {
  it.each([
    ["le presté 30 mil a Caro", 30_000, "Préstamo a Caro"],
    ["ayer le preste plata a Caro 30 mil", 30_000, "Préstamo a Caro"],
    ["Juan me devolvió 15 mil", -15_000, "Me devolvió Juan"],
    ["me devolvió 15 mil Juan", -15_000, "Me devolvió Juan"],
  ])("PHR-12 %s", (phrase, expected, detail) => {
    // Given money that he lends or gets back
    // When it is read
    const result = read(phrase);
    // Then it adds to Deuda, or subtracts from it, and nothing is missing
    expect(result).toMatchObject({ categoryId: "debt", detail, missing: [] });
    expect(result.amount?.cents).toBe(expected * 100);
  });

  it("PHR-12 what he owes stays to complete", () => {
    // Given a debt that moved no money yet
    // When it is read
    const result = read("le debo 50 mil a Pablo");
    // Then it is understood, but it is not a finished expense
    expect(result).toMatchObject({ categoryId: "debt", detail: "Le debo a Pablo", missing: ["debt"] });
    expect(result.amount?.cents).toBe(5_000_000);
  });
});

describe("PHR-13 instalments said by their amount", () => {
  it.each([
    ["zapatillas 3 cuotas de 20 mil tarjeta ciudad", 60_000, 3, "Zapatillas"],
    ["zapatillas en tres cuotas de veinte mil pesos tarjeta ciudad", 60_000, 3, "Zapatillas"],
    ["zapatillas en 6 cuotas de $15.500,50 tarjeta ciudad", 93_003, 6, "Zapatillas"],
    ["2 zapatillas 3 cuotas de 20 tarjeta ciudad", 60_000, 3, "2 zapatillas"],
    ["zapatillas 60 mil en 3 cuotas de 20 mil tarjeta ciudad", 60_000, 3, "Zapatillas"],
    ["zapatillas 60 mil en 3 cuotas tarjeta ciudad", 60_000, 3, "Zapatillas"],
  ])("PHR-13 %s", (phrase, expected, installments, detail) => {
    // Given a purchase whose instalments may be said by their amount
    // When it is read
    const result = read(phrase);
    // Then the amount is the total, and the instalment's amount is not left in the detail
    expect(result).toMatchObject({ installments, detail, amount: { cents: expected * 100, currency: "ARS" } });
  });

  it("PHR-13 in dollars too", () => {
    // Given instalments in dollars
    // When they are read
    // Then the total is in dollars
    expect(read("curso 3 cuotas de 20 dólares tarjeta ciudad").amount).toEqual({ cents: 6_000, currency: "USD" });
  });
});

describe("ADR-0021 how a text is compared", () => {
  it("ADR-0021 capitals, accents and punctuation do not matter, and the ñ does", () => {
    // Given the same text written in several ways
    // When it is normalised
    // Then it is one text
    expect(normalize("  Almacén  DON Pepe. ")).toBe("almacen don pepe");
    expect(normalize("Ñoquis")).toBe("ñoquis");
  });
});

/** People he already has; he owes money to Pablo. */
const people = [{ name: "Juan", isOwed: false }, { name: "Mi hermano", isOwed: false }, { name: "Pablo", isOwed: true }];
const readWith = (phrase: string, changes: Partial<Context> = {}) => read(phrase, { people, ...changes });

describe("PHR-14 the parts of a split expense", () => {
  it.each([
    ["60 mil cena, 20 mil Juan y 20 mil Caro", ["Juan 20000", "Caro 20000"]],
    ["60 mil cena, Juan 20 mil y Caro 15 mil", ["Juan 20000", "Caro 15000"]],
    ["60 mil cena, Juan me debe 20 mil", ["Juan 20000"]],
    ["60 mil cena, Juan y Caro me deben 20 mil cada uno", ["Juan 20000", "Caro 20000"]],
    ["60 mil cena, 20 mil de juan", ["Juan 20000"]],
    ["60 cena, 20 Juan y 20 Caro", ["Juan 20000", "Caro 20000"]],
    ["60 mil cena a medias con Juan", ["Juan 30000"]],
    ["cena a medias con juan 60 mil", ["Juan 30000"]],
    ["60 mil cena a medias con mi hermano", ["Mi hermano 30000"]],
    ["60 mil cena mitad con caro", ["Caro 30000"]],
    ["60 mil cena entre 3 con Juan y Caro", ["Juan 20000", "Caro 20000"]],
    ["60 mil cena entre tres con juan y caro", ["Juan 20000", "Caro 20000"]],
    ["60 mil cena entre 4 con Juan, Caro y Ana", ["Juan 15000", "Caro 15000", "Ana 15000"]],
    ["60 mil cena entre Juan, Caro y yo", ["Juan 20000", "Caro 20000"]],
  ])("PHR-14 %s", (phrase, expected) => {
    // Given an expense he paid for several people
    // When it is read
    const result = readWith(phrase);
    // Then each one has their part, and the amount and the detail are the ones of the whole expense
    expect(result.shares.map(({ person, cents }) => `${person} ${cents / 100}`)).toEqual(expected);
    expect(result).toMatchObject({ amount: { cents: 6_000_000, currency: "ARS" }, detail: "Cena" });
  });

  it("PHR-14 the cents that do not divide are his", () => {
    // Given an amount that three cannot share evenly
    // When it is read
    const result = readWith("100 pesos café entre 3 con Juan y Caro");
    // Then the others owe the same, and nobody owes a fraction of a cent
    expect(result.shares.map(({ cents }) => cents)).toEqual([3333, 3333]);
  });

  it("PHR-14 in dollars and in instalments, the parts are of the total", () => {
    // Given one in dollars and another one said by its instalments
    // Then the parts have the currency of the expense, and are of everything he pays
    expect(readWith("60 dólares cena, 20 Juan")).toMatchObject({ amount: { cents: 6000, currency: "USD" }, shares: [{ person: "Juan", cents: 2000 }] });
    expect(readWith("zapatillas 3 cuotas de 20 mil tarjeta ciudad a medias con Juan")).toMatchObject({
      amount: { cents: 6_000_000 }, installments: 3, detail: "Zapatillas", shares: [{ person: "Juan", cents: 3_000_000 }],
    });
  });

  it.each([
    ["14 mil pollo con papas", "Pollo con papas"],
    ["2 cafés 9 mil", "2 cafés"],
    ["60 mil cena con Juan", "Cena con Juan"],
    ["20 mil Juan", "Juan"],
    ["60 mil cena, 3 mil propina", "Cena, 3 mil propina"],
    ["30 mil mesa entre 2 sillas", "Mesa entre 2 sillas"],
    ["20 mil cena, 60 mil Juan", "20 mil cena, Juan"],
  ])("PHR-14 it does not see parts where there are none: %s", (phrase, detail) => {
    // Given a phrase that does not split anything
    // Then there are no parts and the detail says it all
    expect(readWith(phrase)).toMatchObject({ shares: [], detail });
  });

  it("PHR-14, CAT-09 a person of the parts still says the category", () => {
    // Given an invented nickname as a key word
    const categories = context.categories.map((one) => (one.id === "friends" ? { ...one, keywords: ["Pepi"] } : one));
    // Then the category comes from it, although the detail no longer names that person
    expect(readWith("60 mil cena a medias con Pepi", { categories })).toMatchObject({ detail: "Cena", categoryId: "friends", categoryFrom: "keyword" });
    expect(readWith("60 mil cena a medias con Juan, amigos")).toMatchObject({ detail: "Cena", categoryId: "friends", categoryFrom: "named", shares: [{ person: "Juan" }] });
  });

  it("PHR-14 until the app can save the parts, the names stay in the detail", () => {
    // Given a screen that does not know about people
    // Then nothing he said is lost
    expect(read("60 mil cena a medias con Juan")).toMatchObject({ detail: "Cena a medias con Juan", shares: [] });
  });
});

describe("DEBT-01, DEBT-02 who a debt is with", () => {
  it.each([
    ["le presté 30 mil a Caro", 30_000, { kind: "lent", person: "Caro" }],
    ["Juan me devolvió 15 mil", -15_000, { kind: "returned", person: "Juan" }],
    ["mi hermano me devolvió 15 mil", -15_000, { kind: "returned", person: "Mi hermano" }],
    ["Ana me prestó 50 mil", -50_000, { kind: "borrowed", person: "Ana" }],
    ["le pagué 50 mil a Pablo", 50_000, { kind: "paid", person: "Pablo" }],
    ["le devolví 50 mil a pablo", 50_000, { kind: "paid", person: "Pablo" }],
  ])("DEBT-01 %s", (phrase, expected, debt) => {
    // Given money that moves because of a debt
    // When it is read
    const result = readWith(phrase);
    // Then it says with whom, and what comes in is negative
    expect(result).toMatchObject({ categoryId: "debt", debt, missing: [] });
    expect(result.amount?.cents).toBe(expected * 100);
  });

  it("DEBT-01 paying somebody he owes nothing is an expense like any other", () => {
    expect(readWith("le pagué 50 mil a Marta")).toMatchObject({ debt: null, categoryId: null });
  });

  it.each([
    ["le debo 50 mil a Pablo", { detail: "Le debo a Pablo", categoryId: "debt", dueOn: null }],
    ["le debo 50 mil a Pablo para el 20/2", { detail: "Le debo a Pablo", categoryId: "debt", dueOn: "2027-02-20" }],
    ["le debo 50 mil a Pablo para el 10", { detail: "Le debo a Pablo", categoryId: "debt", dueOn: "2027-02-10" }],
    ["le debo 50 mil a Pablo para el 20 de enero", { detail: "Le debo a Pablo", categoryId: "debt", dueOn: "2027-01-20" }],
    ["le debo 50 mil a Pablo para el 5/1", { detail: "Le debo a Pablo", categoryId: "debt", dueOn: "2028-01-05" }],
    ["le debo 50 mil a Pablo de una entrada, amigos", { detail: "Una entrada", categoryId: "friends", dueOn: null }],
  ])("DEBT-04, DEBT-05 %s", (phrase, expected) => {
    // Given something he owes, maybe with a date and with what it was
    // Then the date is never in the past, and it counts as today
    expect(readWith(phrase)).toMatchObject({ ...expected, date: "2027-01-15", amount: { cents: 5_000_000 }, debt: { kind: "owed", person: "Pablo" } });
  });
});
