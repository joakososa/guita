// Contract test of the HTTP API against docs/contracts/openapi.yaml (ADR-0014): every answer's status is documented
// for its operation, its body matches the documented schema, its documented headers are present, and every
// documented answer is exercised by some scenario here. Given-When-Then.

import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import openapiText from "../docs/contracts/openapi.yaml?raw";
import { call, token, type CallOptions } from "./helpers";
import { deref, schemaErrors } from "./contract";

type Operation = { responses: Record<string, Response> };
type Response = {
  headers?: Record<string, { required?: boolean; schema: unknown }>;
  content?: Record<string, { schema: unknown }>;
};

const openapi = deref(parse(openapiText)) as { paths: Record<string, Record<string, Operation>> };
const exercised = new Set<string>();

/** The documented path template for a concrete path; literal paths win over templated ones. */
function templateFor(path: string): string | undefined {
  const pathOnly = path.split("?")[0]!;
  const matches = Object.keys(openapi.paths).filter((template) => {
    const pattern = template.replace(/\{[^}]+\}/g, "[^/]+");
    return new RegExp(`^${pattern}$`).test(pathOnly);
  });
  return matches.sort((a, b) => (a.match(/\{/g)?.length ?? 0) - (b.match(/\{/g)?.length ?? 0))[0];
}

/** Checks one real answer against the contract and records it as exercised. */
function expectConforms(method: string, path: string, res: { status: number; headers: Headers; body: unknown }) {
  const template = templateFor(path);
  expect(template, `${path} is documented`).toBeDefined();
  const operation = openapi.paths[template!]![method.toLowerCase()];
  expect(operation, `${method} ${template} is documented`).toBeDefined();
  const response = operation!.responses[String(res.status)];
  expect(response, `${method} ${template} documents status ${res.status}`).toBeDefined();
  for (const [name, header] of Object.entries(response!.headers ?? {})) {
    const value = res.headers.get(name);
    if (header.required) expect(value, `header ${name}`).not.toBeNull();
    if (value !== null) expect(schemaErrors(header.schema, value), `header ${name}`).toEqual([]);
  }
  const schema = response!.content?.["application/json"]?.schema;
  if (schema) expect(schemaErrors(schema, res.body), `${method} ${path} ${res.status} body`).toEqual([]);
  exercised.add(`${method.toUpperCase()} ${template} ${res.status}`);
}

async function when(method: string, path: string, opts: CallOptions = {}) {
  const res = await call(method, path, opts);
  expectConforms(method, path, res);
  return res;
}

const noToken = { jwt: null };
const otherEmail = async () => ({ jwt: await token({ email: "otro@example.com" }) });
const notConfigured = { env: { POLICY_AUD: "" } };

/** Without a session, with somebody else's, and with Access not configured. */
async function whenRefused(operations: [string, string][]) {
  for (const [method, path] of operations) {
    const body = method === "GET" ? undefined : {};
    expect((await when(method, path, { body, ...noToken })).status).toBe(401);
    expect((await when(method, path, { body, ...(await otherEmail()) })).status).toBe(403);
    expect((await when(method, path, { body, ...notConfigured })).status).toBe(500);
  }
}

describe("API contract (docs/contracts/openapi.yaml)", () => {
  it("GET /api/me: 200, 401, 403 and 500 match the contract", async () => {
    // Given a valid session, no session, another email, or a Worker without Access configured
    // When /api/me is called
    // Then each answer is documented and matches its schema
    expect((await when("GET", "/api/me")).status).toBe(200);
    expect((await when("GET", "/api/me", noToken)).status).toBe(401);
    expect((await when("GET", "/api/me", await otherEmail())).status).toBe(403);
    expect((await when("GET", "/api/me", notConfigured)).status).toBe(500);
  });

  it.each([
    ["/api/categories", { name: "De contrato", color: "#2f6fde" }],
    ["/api/cards", { name: "De contrato", owner: "Ana", dates: { from: "2027-01", closingDay: 25, dueDay: 5, dollarsDay: 28 } }],
  ])("%s: every answer matches the contract", async (path, data) => {
    // Given a new one
    const id = crypto.randomUUID();
    const one = `${path}/${id}`;
    // When it is added, repeated, listed, changed or sent wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("POST", path, { body: { id, ...data } })).status).toBe(201);
    expect((await when("POST", path, { body: { id, ...data } })).status).toBe(200);
    expect((await when("POST", path, { body: data })).status).toBe(409);
    expect((await when("POST", path, { body: {} })).status).toBe(400);
    expect((await when("GET", path)).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, archived: true } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, archived: true } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { archived: true } })).status).toBe(400);
    expect((await when("PATCH", `${path}/${crypto.randomUUID()}`, { body: { version: 1, archived: true } })).status).toBe(404);
    await whenRefused([["GET", path], ["POST", path], ["PATCH", one]]);
  });

  it("/api/people: every answer matches the contract", async () => {
    // Given somebody he splits an expense with
    const name = `Ana ${crypto.randomUUID().slice(0, 8)}`;
    const body = { phrase: "2 mil taxi", date: "2027-01-15", loadedAt: "2027-01-15T12:00:00.000Z", amount: { cents: 200_000, currency: "ARS" }, shares: [{ person: name, cents: 100_000 }] };
    const { personId } = (await when("POST", "/api/expenses", { body })).body.shares[0];
    const one = `/api/people/${personId}`;
    // When they are listed, renamed or sent wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("GET", "/api/people")).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, name: `${name} 2` } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, name } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { name } })).status).toBe(400);
    expect((await when("PATCH", `/api/people/${crypto.randomUUID()}`, { body: { version: 1, name } })).status).toBe(404);
    await whenRefused([["GET", "/api/people"], ["PATCH", one]]);
  });

  it("/api/debts: every answer matches the contract", async () => {
    // Given something he owes Ana
    const [id, categoryId] = [crypto.randomUUID(), crypto.randomUUID()];
    await call("POST", "/api/categories", { body: { id: categoryId, name: `Deudas ${categoryId.slice(0, 8)}`, color: "#2f6fde" } });
    const body = { id, person: "Ana", side: "his", detail: "Entrada", amount: { cents: 5_000_000, currency: "ARS" }, categoryId, date: "2027-01-15", dueOn: "2027-02-20" };
    const one = `/api/debts/${id}`;
    // When it is recorded, repeated, listed, changed or sent wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("POST", "/api/debts", { body })).status).toBe(201);
    expect((await when("POST", "/api/debts", { body })).status).toBe(200);
    expect((await when("POST", "/api/debts", { body: { ...body, detail: "Otra" } })).status).toBe(409);
    expect((await when("POST", "/api/debts", { body: {} })).status).toBe(400);
    expect((await when("GET", "/api/debts")).body.items).not.toHaveLength(0);
    expect((await when("PATCH", one, { body: { version: 1, discarded: true } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, discarded: true } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { discarded: true } })).status).toBe(400);
    expect((await when("PATCH", `/api/debts/${crypto.randomUUID()}`, { body: { version: 1, discarded: true } })).status).toBe(404);
    await whenRefused([["GET", "/api/debts"], ["POST", "/api/debts"], ["PATCH", one]]);
  });

  it("/api/expenses: every answer matches the contract", async () => {
    // Given an expense in dollars, to see every datum with a value
    const id = crypto.randomUUID();
    const body = {
      id,
      phrase: "20 dólares curso",
      date: "2027-01-15",
      loadedAt: "2027-01-15T12:00:00.000Z",
      amount: { cents: 2000, currency: "USD" },
      rate: { cents: 150_000, source: "manual", day: "2027-01-15" },
    };
    const one = `/api/expenses/${id}`;
    // When it is saved, repeated, listed, changed or sent wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("POST", "/api/expenses", { body })).status).toBe(201);
    expect((await when("POST", "/api/expenses", { body })).status).toBe(200);
    expect((await when("POST", "/api/expenses", { body: { ...body, phrase: "otra" } })).status).toBe(409);
    expect((await when("POST", "/api/expenses", { body: {} })).status).toBe(400);
    expect((await when("GET", "/api/expenses?month=2027-01")).status).toBe(200);
    expect((await when("GET", "/api/expenses")).status).toBe(400);
    expect((await when("PATCH", one, { body: { version: 1, discarded: true } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, discarded: true } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { discarded: true } })).status).toBe(400);
    expect((await when("PATCH", `/api/expenses/${crypto.randomUUID()}`, { body: { version: 1, discarded: true } })).status).toBe(404);
    await whenRefused([["GET", "/api/expenses?month=2027-01"], ["POST", "/api/expenses"], ["PATCH", one]]);
  });

  it("/api/budgets: every answer matches the contract", async () => {
    // Given a category, and a month being built after another one
    const categoryId = crypto.randomUUID();
    await call("POST", "/api/categories", { body: { id: categoryId, name: `Prueba ${categoryId.slice(0, 8)}`, color: "#2f6fde" } });
    const [first, id] = [crypto.randomUUID(), crypto.randomUUID()];
    await call("POST", "/api/budgets", { body: { id: first, startedOn: "2027-01-04", salaryCents: 100_000_000 } });
    await call("PATCH", `/api/budgets/${first}`, { body: { version: 1, confirmed: true } });
    const body = { id, startedOn: "2027-02-04", salaryCents: 100_000_000 };
    const one = `/api/budgets/${id}`;
    const estimates = `${one}/estimates`;
    const estimate = { id: crypto.randomUUID(), categoryId, cents: 5_000_000 };
    const missing = `/api/budgets/${crypto.randomUUID()}`;
    // When it is created, repeated, listed, changed or sent wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("POST", "/api/budgets", { body })).status).toBe(201);
    expect((await when("POST", "/api/budgets", { body })).status).toBe(200);
    expect((await when("POST", "/api/budgets", { body: { ...body, id: undefined, startedOn: "2027-03-04" } })).status).toBe(409);
    expect((await when("POST", "/api/budgets", { body: {} })).status).toBe(400);
    expect((await when("POST", estimates, { body: estimate })).status).toBe(201);
    expect((await when("POST", estimates, { body: estimate })).status).toBe(200);
    expect((await when("POST", estimates, { body: {} })).status).toBe(400);
    expect((await when("POST", `${missing}/estimates`, { body: estimate })).status).toBe(404);
    expect((await when("GET", "/api/budgets")).status).toBe(200);
    expect((await when("GET", one)).status).toBe(200);
    expect((await when("GET", missing)).status).toBe(404);
    expect((await when("PATCH", one, { body: { version: 1, confirmed: true } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, savingsCents: 0 } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { savingsCents: 0 } })).status).toBe(400);
    expect((await when("PATCH", missing, { body: { version: 1, savingsCents: 0 } })).status).toBe(404);
    await whenRefused([["GET", "/api/budgets"], ["POST", "/api/budgets"], ["GET", one], ["PATCH", one], ["POST", estimates]]);
    // And the same with another income
    const incomes = `${one}/incomes`;
    const income = { id: crypto.randomUUID(), cents: 50_000_000, date: "2027-02-18", detail: "Aguinaldo" };
    const its = `/api/incomes/${income.id}`;
    expect((await when("POST", incomes, { body: income })).status).toBe(201);
    expect((await when("POST", incomes, { body: income })).status).toBe(200);
    expect((await when("POST", incomes, { body: {} })).status).toBe(400);
    expect((await when("POST", `${missing}/incomes`, { body: income })).status).toBe(404);
    expect((await when("PATCH", its, { body: { version: 1, cents: 1 } })).status).toBe(200);
    expect((await when("PATCH", its, { body: { version: 1, cents: 1 } })).status).toBe(409);
    expect((await when("PATCH", its, { body: { cents: 1 } })).status).toBe(400);
    expect((await when("PATCH", `/api/incomes/${crypto.randomUUID()}`, { body: { version: 1, cents: 1 } })).status).toBe(404);
    await whenRefused([["POST", incomes], ["PATCH", its]]);
  });

  it("/api/recurring: every answer matches the contract", async () => {
    // Given a category and a card
    const [categoryId, cardId, id] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    await call("POST", "/api/categories", { body: { id: categoryId, name: `Prueba ${categoryId.slice(0, 8)}`, color: "#2f6fde" } });
    await call("POST", "/api/cards", { body: { id: cardId, name: `Prueba ${cardId.slice(0, 8)}` } });
    const body = { id, detail: "Música", categoryId, payment: { method: "card", cardId }, currency: "USD", fromMonth: "2027-01", cents: 1_000 };
    const one = `/api/recurring/${id}`;
    // When it is added, repeated, listed, changed or sent wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("POST", "/api/recurring", { body })).status).toBe(201);
    expect((await when("POST", "/api/recurring", { body })).status).toBe(200);
    expect((await when("POST", "/api/recurring", { body: { ...body, cents: 1 } })).status).toBe(409);
    expect((await when("POST", "/api/recurring", { body: {} })).status).toBe(400);
    expect((await when("GET", "/api/recurring")).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, untilMonth: "2027-03", amount: { from: "2027-02", cents: 2 } } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, untilMonth: null } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { untilMonth: null } })).status).toBe(400);
    expect((await when("PATCH", `/api/recurring/${crypto.randomUUID()}`, { body: { version: 1, untilMonth: null } })).status).toBe(404);
    await whenRefused([["GET", "/api/recurring"], ["POST", "/api/recurring"], ["PATCH", one]]);
  });

  it("/api/payments, the charges and /api/card-rules: every answer matches the contract", async () => {
    // Given a card with a purchase in a past statement
    const cardId = crypto.randomUUID();
    const id = crypto.randomUUID();
    const purchase = { phrase: "campera", date: "2027-01-10", loadedAt: "2027-01-10T12:00:00.000Z", amount: { cents: 5000, currency: "ARS" }, payment: { method: "card", cardId } };
    const body = { id, cardId, month: "2027-01", currency: "ARS", paidOn: "2027-02-05", pesosCents: 5100 };
    const one = `/api/payments/${id}`;
    const charges = `/api/cards/${cardId}/charges/2027-01`;
    await call("POST", "/api/cards", { body: { id: cardId, name: `Prueba ${cardId.slice(0, 8)}`, dates: { from: "2027-01", closingDay: 25, dueDay: 5 } } });
    await call("POST", "/api/expenses", { body: purchase });
    // When he copies its charges, marks it as paid, repeats it, corrects it or sends it wrong, and changes his rules
    // Then each answer matches the contract
    expect((await when("PUT", charges, { body: { cents: 100 } })).status).toBe(200);
    expect((await when("PUT", charges, { body: {} })).status).toBe(400);
    expect((await when("PUT", `/api/cards/${crypto.randomUUID()}/charges/2027-01`, { body: { cents: 100 } })).status).toBe(404);
    expect((await when("POST", "/api/payments", { body })).status).toBe(201);
    expect((await when("POST", "/api/payments", { body })).status).toBe(200);
    expect((await when("POST", "/api/payments", { body: { ...body, id: undefined } })).status).toBe(409);
    expect((await when("POST", "/api/payments", { body: {} })).status).toBe(400);
    expect((await when("GET", "/api/payments")).body).not.toHaveLength(0);
    expect((await when("PATCH", one, { body: { version: 1, discarded: true } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { version: 1, discarded: true } })).status).toBe(409);
    expect((await when("PATCH", one, { body: { discarded: true } })).status).toBe(400);
    expect((await when("PATCH", `/api/payments/${crypto.randomUUID()}`, { body: { version: 1, discarded: true } })).status).toBe(404);
    const { version } = (await when("GET", "/api/card-rules")).body;
    expect((await when("PATCH", "/api/card-rules", { body: { version, limitCents: 7000 } })).status).toBe(200);
    expect((await when("PATCH", "/api/card-rules", { body: { version, limitCents: 7000 } })).status).toBe(409);
    expect((await when("PATCH", "/api/card-rules", { body: {} })).status).toBe(400);
    await whenRefused([["GET", "/api/payments"], ["POST", "/api/payments"], ["PATCH", one], ["PUT", charges], ["GET", "/api/card-rules"], ["PATCH", "/api/card-rules"]]);
  });

  it("months, what was learned and downloads: every answer matches the contract", async () => {
    // Given an expense that taught something
    const category = crypto.randomUUID();
    await call("POST", "/api/categories", { body: { id: category, name: `Prueba ${category.slice(0, 8)}`, color: "#2f6fde" } });
    await call("POST", "/api/expenses", {
      body: {
        phrase: "14 mil pollo",
        detail: "Pollo",
        amount: { cents: 1_400_000, currency: "ARS" },
        categoryId: category,
        date: "2027-02-15",
        loadedAt: "2027-02-15T12:00:00.000Z",
      },
    });
    // When each one is asked for, right and wrong, with and without a session
    // Then each answer matches the contract
    expect((await when("GET", "/api/months/2027-02")).status).toBe(200);
    expect((await when("GET", "/api/months/febrero")).status).toBe(400);
    const learned = await when("GET", "/api/learned");
    expect(learned.status).toBe(200);
    expect((await when("GET", "/api/learned?since=ayer")).status).toBe(400);
    const one = `/api/learned/${learned.body[0].id}`;
    expect((await when("PATCH", one, { body: { forgotten: true } })).status).toBe(200);
    expect((await when("PATCH", one, { body: { forgotten: false } })).status).toBe(400);
    expect((await when("PATCH", `/api/learned/${crypto.randomUUID()}`, { body: { forgotten: true } })).status).toBe(404);
    expect((await when("GET", "/api/downloads")).status).toBe(200);
    expect((await when("POST", "/api/downloads")).status).toBe(200);
    expect((await when("GET", "/api/expenses.csv")).status).toBe(200);
    await whenRefused([
      ["GET", "/api/months/2027-02"],
      ["GET", "/api/learned"],
      ["PATCH", one],
      ["GET", "/api/downloads"],
      ["POST", "/api/downloads"],
      ["GET", "/api/expenses.csv"],
    ]);
  });

  it("/api/dollar: every answer matches the contract", async () => {
    // Given that there was never a rate, and then that there is one
    // When it is asked for, with and without a session
    // Then each answer matches the contract
    await when("GET", "/api/dollar");
    const quotes = () => Response.json([{ slug: "bancor", ask: 1500, bid: 1450, usdType: "Oficial", lastSeenAt: new Date().toISOString() }]);
    expect((await when("GET", "/api/dollar", { fetch: async () => quotes() })).body.rate.source).toBe("bancor");
    await whenRefused([["GET", "/api/dollar"]]);
  });

  it("an unknown /api route: 404 and 401 match the contract", async () => {
    // Given a route that does not exist
    // When it is called with and without a session
    // Then the answers match the contract
    expect((await when("GET", "/api/nope")).status).toBe(404);
    expect((await when("GET", "/api/nope", noToken)).status).toBe(401);
  });

  it("every documented answer is exercised by a scenario above", () => {
    // Given the contract's operations and statuses
    const documented: string[] = [];
    for (const [template, operations] of Object.entries(openapi.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        for (const status of Object.keys(operation.responses)) documented.push(`${method.toUpperCase()} ${template} ${status}`);
      }
    }
    // When compared with the answers seen in this file
    // Then none is missing: the contract documents nothing that is not tested
    expect(documented.filter((answer) => !exercised.has(answer))).toEqual([]);
  });
});
