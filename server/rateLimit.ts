// Rate limiting for /api/*. Two layers, both fixed-window counters:
//
//   1. per client IP, so one person can't hammer the API;
//   2. a global daily cap per route, so a leaked URL can't run up a bill.
//
// The global cap is the one that protects the wallet: a per-IP limit still lets a hundred
// strangers each spend their own allowance. Google's per-day quota and the OpenRouter credit
// limit stay the hard backstop (docs/specs/06-cost-and-guardrails.md); this is the soft one.
//
// Storage is Netlify Blobs, falling back to this instance's memory when Blobs isn't available
// (local dev, or a transient failure). Read-then-write isn't atomic, so concurrent calls can
// slip past by a count or two. That's fine for a cost guardrail and keeps the hot path cheap.
import { getStore } from "@netlify/blobs";
import { fail } from "./http";

export interface Rule {
  /** Calls allowed per window. */
  max: number;
  windowSec: number;
}

export interface RouteLimits {
  /** Per client IP. */
  perIp: Rule;
  /** Across everyone, per day. Omitted routes are only limited per IP. */
  global?: Rule;
}

const MIN = 60;
const DAY = 24 * 60 * 60;

/**
 * Tuned for one person plus friends: generous enough that normal use never sees a 429,
 * tight enough that a scraper gives up. Menu is strictest because its web-search step is
 * the costliest call in the app (~$0.02).
 */
export const LIMITS: Record<string, RouteLimits> = {
  search: { perIp: { max: 20, windowSec: 10 * MIN }, global: { max: 300, windowSec: DAY } },
  analyze: { perIp: { max: 60, windowSec: 10 * MIN }, global: { max: 600, windowSec: DAY } },
  menu: { perIp: { max: 10, windowSec: 10 * MIN }, global: { max: 60, windowSec: DAY } },
};

export interface Decision {
  ok: boolean;
  /** Seconds until the exhausted window resets. Only set when `ok` is false. */
  retryAfter?: number;
  /** Which limit tripped, for the message the UI shows. */
  scope?: "ip" | "global";
}

/** Netlify puts the real client IP here; the rest are fallbacks for local dev. */
export function clientIp(req: Request): string {
  const header =
    req.headers.get("x-nf-client-connection-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0] ||
    req.headers.get("client-ip") ||
    "";
  return header.trim() || "unknown";
}

const slug = (s: string) => s.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 120);

/** Fixed windows are aligned to the epoch, so every caller agrees on where a window starts. */
export const windowStart = (rule: Rule, now: number) => Math.floor(now / 1000 / rule.windowSec) * rule.windowSec;

/** `now` is passed in rather than read inside, so windows stay testable. */
export interface Counter {
  get(key: string, now: number): Promise<number>;
  set(key: string, value: number, expiresAt: number): Promise<void>;
}

const memory = new Map<string, { count: number; expiresAt: number }>();

const memoryCounter: Counter = {
  async get(key, now) {
    const hit = memory.get(key);
    return hit && hit.expiresAt > now ? hit.count : 0;
  },
  async set(key, value, expiresAt) {
    // Opportunistic sweep: these maps are tiny and the instance is short-lived anyway.
    if (memory.size > 500) for (const [k, v] of memory) if (v.expiresAt <= Date.now()) memory.delete(k);
    memory.set(key, { count: value, expiresAt });
  },
};

function blobCounter(): Counter {
  const store = getStore("ratelimit");
  return {
    async get(key, now) {
      const entry = (await store.get(key, { type: "json", consistency: "strong" })) as {
        count: number;
        expiresAt: number;
      } | null;
      return entry && entry.expiresAt > now ? entry.count : 0;
    },
    async set(key, value, expiresAt) {
      await store.setJSON(key, { count: value, expiresAt });
    },
  };
}

/**
 * Counts one call against every rule for the route and says whether to allow it.
 * Nothing is incremented when a rule is already exhausted, so a blocked caller
 * can't push their own reset further away.
 */
export async function checkRateLimit(
  route: keyof typeof LIMITS | string,
  ip: string,
  counter: Counter = pickCounter(),
  now = Date.now(),
): Promise<Decision> {
  const limits = LIMITS[route];
  if (!limits) return { ok: true };

  const buckets: { key: string; rule: Rule; scope: "ip" | "global" }[] = [
    { key: `${route}:ip:${slug(ip)}:${windowStart(limits.perIp, now)}`, rule: limits.perIp, scope: "ip" },
  ];
  if (limits.global) {
    buckets.push({ key: `${route}:all:${windowStart(limits.global, now)}`, rule: limits.global, scope: "global" });
  }

  try {
    const counts = await Promise.all(buckets.map((b) => counter.get(b.key, now)));
    const trippedAt = counts.findIndex((count, i) => count >= buckets[i].rule.max);
    if (trippedAt >= 0) {
      const { rule, scope } = buckets[trippedAt];
      const resetsAt = (windowStart(rule, now) + rule.windowSec) * 1000;
      return { ok: false, retryAfter: Math.max(1, Math.ceil((resetsAt - now) / 1000)), scope };
    }
    await Promise.all(
      buckets.map((b, i) => counter.set(b.key, counts[i] + 1, (windowStart(b.rule, now) + b.rule.windowSec) * 1000)),
    );
    return { ok: true };
  } catch (err) {
    // Never fail a request because the counter store is down: log and let it through.
    console.warn("rate limit check skipped:", (err as Error).message);
    return { ok: true };
  }
}

function pickCounter(): Counter {
  try {
    return blobCounter();
  } catch {
    return memoryCounter;
  }
}

/** Readable wait: the UI shows this straight to the person. */
function waitLabel(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `${Math.round(minutes / 60)} hour${Math.round(minutes / 60) === 1 ? "" : "s"}`;
}

/**
 * Route guard: returns a 429 Response to send back, or null to carry on.
 * Call it before doing any paid work.
 */
export async function rateLimitGuard(route: string, req: Request): Promise<Response | null> {
  const decision = await checkRateLimit(route, clientIp(req));
  if (decision.ok) return null;
  const wait = waitLabel(decision.retryAfter ?? 60);
  const detail =
    decision.scope === "global"
      ? `Bhook has hit its shared daily limit, which keeps costs predictable. Try again in ${wait}.`
      : `You've made a lot of requests. Try again in ${wait}.`;
  return fail(429, "Too many requests", detail, { "retry-after": String(decision.retryAfter ?? 60) });
}
