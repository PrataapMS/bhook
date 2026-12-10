import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, clientIp, LIMITS, windowStart } from "./rateLimit";

/** Standalone counter so tests never touch Blobs or shared module state. */
function fakeCounter() {
  const data = new Map<string, { count: number; expiresAt: number }>();
  return {
    data,
    async get(key: string, now: number) {
      const hit = data.get(key);
      return hit && hit.expiresAt > now ? hit.count : 0;
    },
    async set(key: string, value: number, expiresAt: number) {
      data.set(key, { count: value, expiresAt });
    },
  };
}

describe("clientIp", () => {
  const req = (headers: Record<string, string>) => new Request("https://x/api/search", { headers });

  it("prefers Netlify's client IP header", () => {
    expect(clientIp(req({ "x-nf-client-connection-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }))).toBe(
      "203.0.113.7",
    );
  });

  it("takes the first hop of x-forwarded-for", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9, 70.41.3.18" }))).toBe("203.0.113.9");
  });

  it("falls back to a constant when nothing identifies the caller", () => {
    expect(clientIp(req({}))).toBe("unknown");
  });
});

describe("windowStart", () => {
  it("aligns windows to the epoch so every caller agrees", () => {
    const rule = { max: 5, windowSec: 600 };
    const boundary = windowStart(rule, 1_000_000_000_000) * 1000;
    expect(windowStart(rule, boundary)).toBe(windowStart(rule, boundary + 599_000));
    expect(windowStart(rule, boundary)).not.toBe(windowStart(rule, boundary + 600_000));
  });
});

describe("checkRateLimit", () => {
  let counter: ReturnType<typeof fakeCounter>;
  const now = 1_700_000_000_000;

  beforeEach(() => {
    counter = fakeCounter();
  });

  const hit = (ip = "1.1.1.1", at = now, route = "search") => checkRateLimit(route, ip, counter, at);

  it("allows calls up to the per-IP limit", async () => {
    for (let i = 0; i < LIMITS.search.perIp.max; i++) {
      expect((await hit()).ok).toBe(true);
    }
  });

  it("blocks the call after the limit and says when to retry", async () => {
    for (let i = 0; i < LIMITS.search.perIp.max; i++) await hit();
    const decision = await hit();
    expect(decision.ok).toBe(false);
    expect(decision.scope).toBe("ip");
    expect(decision.retryAfter).toBeGreaterThan(0);
    expect(decision.retryAfter).toBeLessThanOrEqual(LIMITS.search.perIp.windowSec);
  });

  it("does not count blocked calls, so a caller can't push their own reset away", async () => {
    for (let i = 0; i < LIMITS.search.perIp.max; i++) await hit();
    const first = await hit();
    const second = await hit();
    expect(second.retryAfter).toBe(first.retryAfter);
  });

  it("lets the caller through again in the next window", async () => {
    for (let i = 0; i < LIMITS.search.perIp.max; i++) await hit();
    expect((await hit()).ok).toBe(false);
    const nextWindow = now + LIMITS.search.perIp.windowSec * 1000;
    expect((await hit("1.1.1.1", nextWindow)).ok).toBe(true);
  });

  it("keeps separate allowances per IP", async () => {
    for (let i = 0; i < LIMITS.search.perIp.max; i++) await hit("1.1.1.1");
    expect((await hit("1.1.1.1")).ok).toBe(false);
    expect((await hit("2.2.2.2")).ok).toBe(true);
  });

  it("keeps separate allowances per route", async () => {
    for (let i = 0; i < LIMITS.menu.perIp.max; i++) await hit("1.1.1.1", now, "menu");
    expect((await hit("1.1.1.1", now, "menu")).ok).toBe(false);
    expect((await hit("1.1.1.1", now, "search")).ok).toBe(true);
  });

  it("stops everyone once the global daily cap is reached", async () => {
    const cap = LIMITS.search.global!.max;
    // Spread across many IPs so no per-IP limit trips first.
    for (let i = 0; i < cap; i++) await hit(`10.0.0.${i}`);
    const decision = await hit("10.1.1.1");
    expect(decision.ok).toBe(false);
    expect(decision.scope).toBe("global");
  });

  it("allows anything on an unknown route", async () => {
    expect((await hit("1.1.1.1", now, "health")).ok).toBe(true);
  });

  it("fails open when the counter store is broken", async () => {
    const broken = {
      get: async () => {
        throw new Error("blobs unavailable");
      },
      set: async () => {},
    };
    expect((await checkRateLimit("search", "1.1.1.1", broken, now)).ok).toBe(true);
  });
});
