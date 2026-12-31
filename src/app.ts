import { Hono, type Context } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { requireAccess, type AccessBindings, type AccessIdentity } from "./core/access";
import { currentDollar, type Fetch } from "./dollar";
import { downloadEverything, expensesSheet, lastDownload } from "./downloads";
import { createExpense, findExpenses, monthTotals, updateExpense } from "./expenses";
import { forget, listLearned } from "./learned";
import { cards, categories } from "./lists";
import { handleMcp } from "./mcp";
import { createNote, listNotes, updateNote } from "./notes";
import type { Result } from "./result";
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

  // The MCP connector (docs/specs/mcp.md) is private in the same way: same no-store header (MCP-02) and the same
  // Access gate (MCP-01). Claude reaches it through Access Managed OAuth, which forwards the same JWT (ADR-0013).
  app.use("/mcp", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  app.use("/mcp", requireAccess<Bindings>(deps.getKeyFor));
  app.post("/mcp", (c) => handleMcp(c.req.raw, c.env.DB));
  // Stateless: no SSE stream to open (GET) and no session to close (DELETE) (MCP-04).
  app.all("/mcp", (c) => c.json({ error: "Method not allowed" }, 405, { Allow: "POST" }));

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
      "Content-Disposition": `attachment; filename="guita-gastos-${new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" })}.csv"`,
    }),
  );

  app.get("/api/notes", async (c) => c.json(await listNotes(c.env.DB)));

  app.post("/api/notes", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await createNote(c.env.DB, body, "pwa"));
  });

  app.patch("/api/notes/:id", async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: "Body must be a JSON object" }, 400);
    return reply(c, await updateNote(c.env.DB, c.req.param("id"), body, "pwa"));
  });

  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  // Anything else is a static file (normally served before the Worker runs; this is the fallback).
  app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "Internal error" }, 500);
  });

  return app;
}
