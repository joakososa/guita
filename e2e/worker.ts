// TEST-ONLY Worker for the browser tests. Never deployed: it is only referenced by e2e/wrangler.jsonc, which has
// no routes and no workers.dev URL.
//
// It runs the real app (src/app.ts) but plays the role of Cloudflare Access: it signs a token with a local key and
// adds it to every request, so the PWA can be driven end to end without a real Access login. A test that needs to be
// somebody new says who with `X-Test-Person`.

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createApp, type Bindings } from "../src/app";

type Access = { app: ReturnType<typeof createApp>; tokenFor: (email: string) => Promise<string> };
let ready: Promise<Access> | null = null;

/** What ComparaDólar would answer, invented: 1 dollar at $1.500. */
const quotes = () => [{ slug: "bancor", bid: 1450, ask: 1500, usdType: "Oficial", lastSeenAt: new Date().toISOString() }];

async function init(env: Bindings): Promise<Access> {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: "e2e", alg: "RS256" };
  const tokenFor = (email: string) =>
    new SignJWT({ email })
      .setProtectedHeader({ alg: "RS256", kid: "e2e" })
      .setIssuer(`https://${env.TEAM_DOMAIN}`)
      .setAudience(env.POLICY_AUD ?? "")
      .setIssuedAt()
      .setExpirationTime("2h")
      .sign(privateKey);
  return { app: createApp({ getKeyFor: () => createLocalJWKSet({ keys: [jwk] }), fetch: async () => Response.json(quotes()) }), tokenFor };
}

export default {
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    ready ??= init(env);
    const { app, tokenFor } = await ready;
    const person = request.headers.get("X-Test-Person");
    const email = person ? `${person}@example.com` : env.ALLOWED_EMAIL!;
    const withAccess = new Request(request);
    withAccess.headers.set("Cf-Access-Jwt-Assertion", await tokenFor(email));
    return app.fetch(withAccess, { ...env, ALLOWED_EMAIL: email }, ctx);
  },
};
