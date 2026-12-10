import { afterEach, describe, expect, it, vi } from "vitest";
import { api, Cancelled, TIMEOUTS } from "./api";

/** Stands in for the network: resolves, rejects, or hangs until its signal aborts. */
function stubFetch(handler: (url: string, init: RequestInit) => Promise<Response>) {
  const spy = vi.fn(handler as typeof fetch);
  vi.stubGlobal("fetch", spy);
  return spy;
}

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const failure = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Never settles on its own: only the signal ends it, exactly like a stalled function. */
const hang = (_url: string, init: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init.signal?.addEventListener("abort", () => reject(init.signal!.reason));
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("api", () => {
  it("returns the parsed body on success", async () => {
    stubFetch(async () => ok({ google: "live" }));
    await expect(api.health()).resolves.toEqual({ google: "live" });
  });

  it("sends a timeout signal on every call", async () => {
    const spy = stubFetch(async () => ok({}));
    await api.health();
    expect(spy.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
  });

  it("gives up on a stalled request and says so", async () => {
    // Fake timers don't drive AbortSignal.timeout, so stand in for its clock directly.
    const clock = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    stubFetch(hang);

    const pending = api.search({} as never);
    clock.abort(new DOMException("The operation timed out.", "TimeoutError"));
    await expect(pending).rejects.toThrow(/took too long/i);
  });

  it("gives the menu route the longest ceiling, since its own budget is 25 s", () => {
    expect(TIMEOUTS.menu).toBeGreaterThan(25_000);
    expect(TIMEOUTS.search).toBeLessThan(TIMEOUTS.analyze);
  });

  it("throws Cancelled when the caller aborts, so the UI can stay quiet", async () => {
    stubFetch(hang);
    const controller = new AbortController();
    const pending = api.search({} as never, controller.signal);
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(Cancelled);
  });

  it("reports an unreachable server as being offline", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(api.health()).rejects.toThrow(/offline/i);
  });

  it("shows a 429's detail on its own, without repeating the status", async () => {
    stubFetch(async () => failure(429, { error: "Too many requests", detail: "Try again in 10 minutes." }));
    await expect(api.search({} as never)).rejects.toThrow("Try again in 10 minutes.");
  });

  it("prefixes other errors with what failed", async () => {
    stubFetch(async () => failure(502, { error: "google request failed (500)", detail: "backend error" }));
    await expect(api.search({} as never)).rejects.toThrow("google request failed (500): backend error");
  });

  it("falls back to the status when the body isn't an error object", async () => {
    stubFetch(async () => new Response("<html>oops</html>", { status: 500 }));
    await expect(api.health()).rejects.toThrow("Request failed (500)");
  });

  it("passes the method through to the menu route", async () => {
    const spy = stubFetch(async () => ok({ status: "not_found" }));
    await api.menu("web_search", { placeId: "a", name: "b", address: "c" });
    expect(spy.mock.calls[0]![0]).toBe("/api/menu?method=web_search");
  });
});
