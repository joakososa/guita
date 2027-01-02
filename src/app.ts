import { Hono, type Context } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { requireAccess, type AccessBindings, type AccessIdentity } from "./core/access";
import { addEstimate, createBudget, getBudget, listBudgets, updateBudget } from "./budgets";
import { createDebt, updateDebt } from "./debts";
import { currentDollar, type Fetch } from "./dollar";
import { downloadEverything, expensesSheet, lastDownload } from "./downloads";
import { createExpense, findExpenses, monthTotals, updateExpense } from "./expenses";
import { addIncome, updateIncome } from "./incomes";
import { forget, listLearned } from "./learned";
import { cards, categories } from "./lists";
import { whatIsOwed } from "./owed";
import { listPeople, renamePerson } from "./people";
import { createRecurring, listRecurring, updateRecurring } from "./recurring";
import { getCardRules, updateCardRules } from "./card-rules";
import { listPayments, markPayment, setCharges, updatePayment } from "./payments";
import type { Result } from "./result";
import { today } from "./today";
import { openSession } from "./users";

export interface Bindings extends AccessBindings {
  DB: D1Database;
  ASSETS: Fetcher;
}

export interface AppDeps {
  /** Where Access public keys come from. Production: the team's JWKS URL. Tests: a local key set. */
  getKeyFor: (env: Bindings) => JWTVerifyGetKey;
  /** How the Worker asks other services. Tests: invented answers. */
  fetch?: Fetch;
}

export type AppEnv = { Bindings: Bindings; Variables: { identity: AccessIdentity } };

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function createApp(deps: AppDeps) {
  const app = new Hono<AppEnv>();

  // Every /api response is private and must never be cached by the browser, the service worker or Cloudflare.
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  app.use("/api/*", requireAccess<Bindings>(deps.getKeyFor));

  const reply = (c: { json: (body: unknown, status?: number) => Response }, result: Result<unknown>) => {
    if (result.ok) return c.json(result.value, result.created ? 201 : 200);
    switch (result.error) {
      case "invalid":
        return c.json({ error: result.message }, 400);
      case "not_found":
        return c.json({ error: "Not found" }, 404);
      case "conflict":
        return c.json({ error: "Changed since you read it", current: result.current }, 409);
    }
  };

  const session = (c: Context<AppEnv>) => openSession(c.env.DB, c.var.identity.email, "pwa");

  app.get("/api/me", (c) => c.json({ email: c.var.identity.email }));

  for (const [path, list] of [
    ["/api/categories", categories],
    ["/api/cards", cards],
  ] as const) {
    app.get(path, async (c) => c.json(await list.list(await session(c))));
    app.post(path, async (c) => {
      const body = await readJson(c.req.raw);
      if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
      return reply(c, await list.create(await session(c), body));
    });
    app.patch(`${path}/:id`, async (c) => {
      const body = await readJson(c.req.raw);
      if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
      return reply(c, await list.update(await session(c), c.req.param("id"), body));
    });
  }

  app.get("/api/people", async (c) => c.json(await listPeople(await session(c))));

  app.patch("/api/people/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await renamePerson(await session(c), c.req.param("id"), body));
  });

  app.get("/api/debts", async (c) => c.json(await whatIsOwed(await session(c))));

  app.post("/api/debts", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await createDebt(await session(c), body));
  });

  app.patch("/api/debts/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateDebt(await session(c), c.req.param("id"), body));
  });

  app.get("/api/expenses", async (c) => reply(c, await findExpenses(await session(c), c.req.query())));

  app.post("/api/expenses", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await createExpense(await session(c), body));
  });

  app.patch("/api/expenses/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateExpense(await session(c), c.req.param("id"), body));
  });

  app.get("/api/months/:month", async (c) => reply(c, await monthTotals(await session(c), c.req.param("month"))));

  app.get("/api/budgets", async (c) => c.json(await listBudgets(await session(c))));

  app.get("/api/budgets/:id", async (c) => reply(c, await getBudget(await session(c), c.req.param("id"))));

  app.post("/api/budgets", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await createBudget(await session(c), body));
  });

  app.patch("/api/budgets/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateBudget(await session(c), c.req.param("id"), body));
  });

  app.post("/api/budgets/:id/estimates", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await addEstimate(await session(c), c.req.param("id"), body));
  });

  app.post("/api/budgets/:id/incomes", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await addIncome(await session(c), c.req.param("id"), body));
  });

  app.patch("/api/incomes/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateIncome(await session(c), c.req.param("id"), body));
  });

  app.get("/api/recurring", async (c) => c.json(await listRecurring(await session(c))));

  app.post("/api/recurring", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await createRecurring(await session(c), body));
  });

  app.patch("/api/recurring/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateRecurring(await session(c), c.req.param("id"), body));
  });

  app.get("/api/payments", async (c) => c.json(await listPayments(await session(c))));

  app.post("/api/payments", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await markPayment(await session(c), body));
  });

  app.patch("/api/payments/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updatePayment(await session(c), c.req.param("id"), body));
  });

  app.put("/api/cards/:id/charges/:month", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await setCharges(await session(c), c.req.param("id"), c.req.param("month"), body));
  });

  app.get("/api/card-rules", async (c) => c.json(await getCardRules(await session(c))));

  app.patch("/api/card-rules", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateCardRules(await session(c), body));
  });

  app.get("/api/dollar", async (c) => c.json(await currentDollar(c.env.DB, deps.fetch ?? ((url, init) => fetch(url, init)))));

  app.get("/api/learned", async (c) => reply(c, await listLearned(await session(c), c.req.query("since"))));

  app.patch("/api/learned/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await forget(await session(c), c.req.param("id"), body));
  });

  app.get("/api/downloads", async (c) => c.json(await lastDownload(await session(c))));

  app.post("/api/downloads", async (c) => c.json(await downloadEverything(await session(c))));

  app.get("/api/expenses.csv", async (c) =>
    c.body(await expensesSheet(await session(c)), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="guita-gastos-${today()}.csv"`,
    }),
  );

  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  // Anything else is a static file (normally served before the Worker runs; this is the fallback).
  app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "Internal error" }, 500);
  });

  return app;
}
