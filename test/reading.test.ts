// What the app shows and gives back: totals per day, what it learned and the downloads (docs/specs/days.md,
// learning.md, download.md). Given-When-Then. Every phrase and amount is invented.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newPerson, type Person } from "./helpers";

let me: Person;
let amigos: string;
let super_: string;
let card: string;

const add = async (path: string, body: object, who = me) => {
  const res = await who.call("POST", path, body);
  expect(res.status, res.text).toBe(201);
  return res.body;
};
const pesos = (amount: number) => ({ cents: amount * 100, currency: "ARS" });
const save = (changes: object = {}, who = me) =>
  add(
    "/api/expenses",
    { phrase: "14 mil pollo", detail: "Pollo", amount: pesos(14_000), categoryId: amigos, date: "2027-01-15", loadedAt: "2027-01-15T12:00:00.000Z", ...changes },
    who,
  );
const month = async (which = "2027-01") => (await me.call("GET", `/api/months/${which}`)).body;

beforeEach(async () => {
  me = await newPerson();
  amigos = (await add("/api/categories", { name: "Amigos", color: "#112233" })).id;
  super_ = (await add("/api/categories", { name: "Súper", color: "#445566" })).id;
  card = (await add("/api/cards", { name: "Tarjeta inventada" })).id;
});

describe("Days and month", () => {
  it("DAY-01, DAY-02 each day has its count and its total, with the cards apart and how many were with Mercado Pago", async () => {
    // Given a day with two payments with the account, one in cash and one with a card, and a previous day
    await save();
    await save({ amount: pesos(6_000), categoryId: super_ });
    await save({ amount: pesos(1_000), payment: { method: "cash" } });
    await save({ amount: pesos(30_000), payment: { method: "card", cardId: card }, installments: 3 });
    await save({ amount: pesos(500), date: "2027-01-03" });
    // When the month is asked for
    const { days } = await month();
    // Then the newest day goes first, with everything separated
    expect(days).toEqual([
      {
        date: "2027-01-15",
        count: 4,
        accountCount: 2,
        outCents: 2_100_000,
        cardCents: 3_000_000,
        spentCents: 5_100_000,
        categories: [
          { categoryId: amigos, cents: 4_500_000 },
          { categoryId: super_, cents: 600_000 },
        ],
      },
      { date: "2027-01-03", count: 1, accountCount: 1, outCents: 50_000, cardCents: 0, spentCents: 50_000, categories: [{ categoryId: amigos, cents: 50_000 }] },
    ]);
  });

  it("DAY-03 one to complete counts in the day, and without an amount it adds nothing", async () => {
    // Given one without amount and one without category
    await save({ amount: null });
    await save({ categoryId: null });
    // When the month is asked for
    // Then both count and only one adds
    expect((await month()).days).toMatchObject([{ count: 2, accountCount: 2, outCents: 1_400_000, categories: [{ categoryId: null, cents: 1_400_000 }] }]);
  });

  it("DAY-04 the month has its count and its most expensive day", async () => {
    // Given three days
    await save({ date: "2027-01-02", amount: pesos(9_000) });
    await save({ date: "2027-01-05", amount: pesos(5_000) });
    await save({ date: "2027-01-05", amount: pesos(5_000) });
    await save({ date: "2027-01-09", amount: pesos(1_000) });
    // When the month is asked for
    // Then the day that adds up the most is the most expensive, not the one with the largest expense
    expect(await month()).toMatchObject({ month: "2027-01", count: 4, topDay: "2027-01-05" });
  });

  it("EXP-05 what others owe him of an expense goes to Deuda, and the day still has all that went out", async () => {
    // Given a dinner of $60.000 of which Juan owes him $20.000
    const debt = ((await me.call("GET", "/api/categories")).body as { id: string; role: string }[]).find(({ role }) => role === "debt")!.id;
    await save({ amount: pesos(60_000), shares: [{ person: "Juan", cents: 2_000_000 }] });
    // When the month is asked for
    const { days } = await month();
    // Then only his part is in its category
    expect(days).toMatchObject([{ count: 1, outCents: 6_000_000, spentCents: 6_000_000, categories: [{ categoryId: amigos, cents: 4_000_000 }, { categoryId: debt, cents: 2_000_000 }] }]);
  });

  it("USD-01 dollars add up in pesos", async () => {
    // Given 10 dollars at $1.500
    await save({ amount: { cents: 1_000, currency: "USD" }, rate: { cents: 150_000, source: "manual", day: "2027-01-15" } });
    // When the month is asked for
    // Then they are $15.000
    expect((await month()).days[0].outCents).toBe(1_500_000);
  });

  it("PHR-12 what he is given back subtracts from the total of the day, and is not in the chart", async () => {
    // Given an expense and money that comes back
    await save({ amount: pesos(10_000) });
    await save({ amount: pesos(-4_000), categoryId: super_ });
    // When the month is asked for
    // Then the total is $6.000, and the chart shows the $10.000 spent
    expect((await month()).days[0]).toMatchObject({ count: 2, outCents: 600_000, spentCents: 1_000_000, categories: [{ categoryId: amigos }] });
  });

  it("DAY-05 a month without expenses is empty, and the discarded ones and other people's do not count", async () => {
    // Given a discarded expense and one of another person
    const saved = await save();
    await me.call("PATCH", `/api/expenses/${saved.id}`, { version: 1, discarded: true });
    await save({ categoryId: null }, await newPerson());
    // When the month is asked for
    // Then there is nothing
    expect(await month()).toEqual({ month: "2027-01", count: 0, topDay: null, days: [] });
  });
});

interface Learned {
  id: string;
  text: string;
  forgotten: boolean;
  ambiguous: boolean;
  updatedAt: string;
}
const learned = async (query = "", who = me) => (await who.call("GET", `/api/learned${query}`)).body as Learned[];
const forget = (one: Learned, who = me) => who.call("PATCH", `/api/learned/${one.id}`, { forgotten: true });

describe("What it learned", () => {
  it("LRN-04 he sees everything learned and makes the app forget one thing", async () => {
    // Given an expense that taught a detail and two words
    await save({ detail: "Pollo con papas" });
    const before = await learned();
    expect(before.map(({ text }) => text)).toEqual(["papas", "pollo", "pollo con papas"]);
    // When he makes it forget one word
    const res = await forget(before[0]!);
    // Then only that one goes, and forgetting it again changes nothing
    expect(res.body).toMatchObject({ text: "papas", forgotten: true });
    expect(await learned()).toEqual(before.slice(1));
    expect((await forget(before[0]!)).body).toEqual(res.body);
  });

  it("LRN-04 what was forgotten can be learned again, and is no longer ambiguous", async () => {
    // Given an ambiguous word that he made it forget
    await save({ detail: "Pollo con papas" });
    await save({ detail: "Pollo al horno", categoryId: super_ });
    const word = (await learned()).find(({ text }) => text === "pollo")!;
    expect(word.ambiguous).toBe(true);
    await forget(word);
    // When he loads another expense with it
    await save({ detail: "Pollo frito", categoryId: super_ });
    // Then it is learned with that category
    expect((await learned()).find(({ text }) => text === "pollo")).toMatchObject({ id: word.id, ambiguous: false, categoryId: super_ });
  });

  it("ADR-0021 the phone asks only for what changed since the last time", async () => {
    // Given a phone with everything learned up to a moment
    await save({ detail: "Pollo" });
    const last = (await learned())[0]!;
    await new Promise((resolve) => setTimeout(resolve, 5));
    // When something is forgotten and something else is learned
    await forget(last);
    await save({ detail: "Milanesas" });
    const since = new Date(new Date(last.updatedAt).getTime() + 1).toISOString();
    const changes = await learned(`?since=${since}`);
    // Then only that arrives, with the forgotten one marked
    expect(changes.map(({ text, forgotten }) => [text, forgotten])).toEqual([["milanesas", false], ["milanesas", false], ["pollo", true]]);
  });

  it("ADR-0019 nobody sees or makes the app forget what somebody else taught it", async () => {
    // Given what I taught it
    await save();
    const [mine] = await learned();
    const other = await newPerson();
    // When another person looks and tries to make it forget
    const seen = await learned("", other);
    const res = await forget(mine!, other);
    // Then they see nothing and mine stays
    expect(seen).toEqual([]);
    expect(res.status).toBe(404);
    expect(await learned()).toContainEqual(mine);
  });
});

const TABLES = ["users", "categories", "cards", "card_dates", "expenses", "recurring", "recurring_amounts", "payments", "statement_charges", "card_rules", "budgets", "incomes", "estimates", "learned", "downloads", "audit_log"] as const;

describe("Downloads", () => {
  it("DWN-01 the file is enough to rebuild everything", async () => {
    // Given somebody with a bit of everything: to complete, discarded, in dollars, with a card, corrected and forgotten
    await save({ detail: null });
    const discarded = await save();
    await me.call("PATCH", `/api/expenses/${discarded.id}`, { version: 1, discarded: true });
    await save({ amount: { cents: 1_000, currency: "USD" }, rate: { cents: 150_000, source: "ciudad", day: "2027-01-15" } });
    await save({ payment: { method: "card", cardId: card }, installments: 3, detail: "Zapatillas" });
    await forget((await learned())[0]!);
    await me.call("POST", "/api/downloads");
    // One of his categories inside another one that was created later
    const { id: outings } = (await me.call("POST", "/api/categories", { name: "Salidas", color: "#112233", keywords: ["Pepi"] })).body;
    expect((await me.call("PATCH", `/api/categories/${amigos}`, { version: 1, parentId: outings })).status).toBe(200);
    // And a month with an estimate, adjusted
    const { id: budget } = (await me.call("POST", "/api/budgets", { startedOn: "2027-01-04", salaryCents: 5 })).body;
    await me.call("POST", `/api/budgets/${budget}/estimates`, { categoryId: amigos, cents: 5 });
    await me.call("PATCH", `/api/budgets/${budget}`, { version: 1, confirmed: true });
    await me.call("POST", `/api/budgets/${budget}/estimates`, { categoryId: amigos, cents: 7, reason: "Algo" });
    await me.call("POST", `/api/budgets/${budget}/incomes`, { cents: 3, date: "2027-01-15" });
    // And the dates of the card
    await me.call("PATCH", `/api/cards/${card}`, { version: 1, dates: { from: "2027-01", closingDay: 25, dueDay: 5 } });
    // And something that repeats
    await me.call("POST", "/api/recurring", { detail: "Algo", categoryId: amigos, payment: { method: "cash" }, currency: "ARS", fromMonth: "2027-01", cents: 5 });
    // And a payment, the charges of a statement and his rules
    await me.call("POST", "/api/payments", { cardId: card, month: "2027-01", currency: "ARS", paidOn: "2027-02-05" });
    await me.call("PUT", `/api/cards/${card}/charges/2027-01`, { cents: 5 });
    await me.call("PATCH", "/api/card-rules", { version: 0, limitCents: 5 });
    // And another person with their own
    await save({ categoryId: null }, await newPerson());
    // When he downloads it
    const { body } = await me.call("POST", "/api/downloads");
    // Then loading its rows into an empty database leaves what there was, row by row
    const user = body.tables.users[0].id;
    const read = async () => {
      const found: Record<string, unknown[]> = {};
      for (const table of TABLES) {
        const { results } = await env.DB.prepare(`SELECT * FROM ${table} WHERE ${table === "users" ? "id" : "user_id"} = ?`).bind(user).all();
        found[table] = results.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
      }
      return found;
    };
    const original = await read();
    for (const table of [...TABLES].reverse()) await env.DB.prepare(`DELETE FROM ${table} WHERE ${table === "users" ? "id" : "user_id"} = ?`).bind(user).run();
    for (const table of TABLES) {
      for (const row of body.tables[table]) {
        await env.DB.prepare(`INSERT INTO ${table} (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => "?")})`).bind(...Object.values(row)).run();
      }
    }
    expect(await read()).toEqual(original);
    expect(original.expenses).toHaveLength(4);
    expect([original.estimates!.length, original.incomes!.length, original.card_dates!.length, original.recurring_amounts!.length]).toEqual([2, 1, 1, 1]);
    expect([original.payments!.length, original.statement_charges!.length, original.card_rules!.length]).toEqual([1, 1, 1]);
  });

  it("DWN-03 it says when the last full download was", async () => {
    // Given somebody who never downloaded
    expect((await me.call("GET", "/api/downloads")).body).toEqual({ last: null });
    // When he downloads everything
    const { body } = await me.call("POST", "/api/downloads");
    // Then that is the last one, and the sheet does not count
    await me.call("GET", "/api/expenses.csv");
    expect((await me.call("GET", "/api/downloads")).body).toEqual({ last: body.downloadedAt });
  });

  it("DWN-02 the sheet has every expense that counts, as Excel reads it in Spanish", async () => {
    // Given one with a card, one in dollars, one to complete and one discarded
    await save({ date: "2027-01-01", payment: { method: "card", cardId: card }, installments: 3, amount: { cents: 1_234_550, currency: "ARS" } });
    await save({ date: "2027-01-02", amount: { cents: 1_000, currency: "USD" }, rate: { cents: 151_550, source: "bancor", day: "2027-01-02" }, phrase: '10 dólares; "curso"', detail: "Curso" });
    await save({ date: "2027-01-03", amount: null, categoryId: null, detail: null, phrase: "algo" });
    const discarded = await save();
    await me.call("PATCH", `/api/expenses/${discarded.id}`, { version: 1, discarded: true });
    // When he downloads the sheet
    const res = await me.call("GET", "/api/expenses.csv");
    // Then it has the accents, semicolons and decimal commas that Excel expects
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="guita-gastos-\d{4}-\d\d-\d\d\.csv"$/);
    expect(res.text.replace(/^\uFEFF/, "").trimEnd().split("\r\n")).toEqual([
      "Fecha;Detalle;Categoría;Sub-categoría;Monto;Moneda;Cotización;En pesos;Medio de pago;Tarjeta;Cuotas;Estado;Frase",
      "2027-01-01;Pollo;Amigos;;12345,50;ARS;;12345,50;Tarjeta;Tarjeta inventada;3;;14 mil pollo",
      '2027-01-02;Curso;Amigos;;10,00;USD;1515,50;15155,00;Mercado Pago;;1;;"10 dólares; ""curso"""',
      "2027-01-03;;;;;;;;Mercado Pago;;1;A completar;algo",
    ]);
  });

  it("DWN-02 a text that looks like a formula is never run by Excel", async () => {
    // Given a detail that starts like a formula
    await save({ detail: "=1+1", phrase: "@algo" });
    // When he downloads the sheet
    // Then it arrives as text, and a negative amount is still a number
    await save({ amount: pesos(-500), date: "2027-01-20" });
    const lines = (await me.call("GET", "/api/expenses.csv")).text.split("\r\n");
    expect(lines[1]).toContain(";'=1+1;");
    expect(lines[1]).toContain(";'@algo");
    expect(lines[2]).toContain(";-500,00;");
  });

  it("ADR-0019 the downloads have nothing of anybody else", async () => {
    // Given an expense of another person
    const other = await newPerson();
    await save({ categoryId: null, detail: "Ajeno" }, other);
    // When I download everything
    const all = JSON.stringify((await me.call("POST", "/api/downloads")).body);
    const sheet = (await me.call("GET", "/api/expenses.csv")).text;
    // Then it is not there
    expect(all + sheet).not.toContain("Ajeno");
    expect(all).not.toContain(other.email);
  });
});
