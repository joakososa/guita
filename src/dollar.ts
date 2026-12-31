// The official dollar to buy, from ComparaDólar (docs/specs/dollars.md, ADR-0020). Changing the source touches only this
// file. Its API is documented in https://comparadolar.ar/openapi.json.

const SOURCE = "https://api.comparadolar.ar/usd";
const BANKS = { bancor: "bancor", "banco-ciudad": "ciudad" } as const;
const TIMEOUT_MS = 4000;
/** Pesos per dollar. Out of this it is a mistake of the source, not a price. */
const RANGE = { min: 100, max: 100_000 };
const OPENING = "10:00";

type Bank = (typeof BANKS)[keyof typeof BANKS];
interface Rate {
  cents: number;
  source: Bank;
  day: string;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The cheapest of the most recent day. If it is not from today, it asks for it; if it cannot, it says it is outdated. */
export async function currentDollar(db: D1Database, fetch: Fetch): Promise<{ rate: Rate | null; outdated: boolean }> {
  const saved = await savedRate(db);
  if (saved?.day === localTime(new Date()).day) return { rate: saved, outdated: false };

  const rates = await askSource(fetch);
  if (!rates.length) return { rate: saved, outdated: true };
  const now = new Date().toISOString();
  await db.batch(
    rates.map(({ source, cents, day }) =>
      db
        .prepare(
          `INSERT INTO dollar_rates (bank, rate_cents, rate_day, fetched_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (bank) DO UPDATE SET rate_cents = excluded.rate_cents, rate_day = excluded.rate_day, fetched_at = excluded.fetched_at`,
        )
        .bind(source, cents, day, now),
    ),
  );
  return { rate: await savedRate(db), outdated: false };
}

/** The last one the app knows, without asking for it. */
export async function savedRate(db: D1Database): Promise<Rate | null> {
  return db
    .prepare("SELECT rate_cents AS cents, bank AS source, rate_day AS day FROM dollar_rates ORDER BY rate_day DESC, rate_cents LIMIT 1")
    .first<Rate>();
}

/** The usable rates of the two banks; none if the source fails, because it must never stop an expense. */
async function askSource(fetch: Fetch): Promise<Rate[]> {
  try {
    const response = await fetch(SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const quotes: unknown = response.ok ? await response.json() : null;
    if (!Array.isArray(quotes)) throw new Error(`Unexpected answer (${response.status})`);
    return quotes.map(readQuote).filter((rate) => rate !== null);
  } catch (error) {
    console.warn("Dollar rate not available", error);
    return [];
  }
}

/** `ask` is what the bank sells at, so what Joaquin pays. */
function readQuote(quote: unknown): Rate | null {
  if (typeof quote !== "object" || quote === null) return null;
  const { slug, ask, bid, usdType, stale, lastSeenAt, hours } = quote as Record<string, unknown>;
  const source = typeof slug === "string" && Object.hasOwn(BANKS, slug) ? BANKS[slug as keyof typeof BANKS] : null;
  const seen = new Date(typeof lastSeenAt === "string" ? lastSeenAt : NaN);
  if (!source || usdType !== "Oficial" || stale === true || Number.isNaN(seen.getTime())) return null;
  if (typeof ask !== "number" || ask < RANGE.min || ask > RANGE.max || (typeof bid === "number" && bid > ask)) return null;

  // Until the bank opens, what it shows is the price of the day before.
  const opening = (hours as { open?: unknown } | null | undefined)?.open;
  const { day, time } = localTime(seen);
  const isBeforeOpening = time < (typeof opening === "string" ? opening : OPENING);
  return { cents: Math.round(ask * 100), source, day: isBeforeOpening ? localTime(new Date(seen.getTime() - 86_400_000)).day : day };
}

/** Day (YYYY-MM-DD) and time (HH:MM) in Argentina. */
function localTime(date: Date): { day: string; time: string } {
  const [day, time] = date.toLocaleString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).split(" ") as [string, string];
  return { day, time: time.slice(0, 5) };
}
