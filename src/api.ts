import type {
  AnalyzeRequest,
  ApiError,
  HealthResponse,
  MenuMethod,
  MenuRequest,
  MenuResult,
  ReviewAnalysis,
  SearchRequest,
  SearchResponse,
} from "../shared/types";

/**
 * Per-route ceilings. Without them a stalled function leaves a card spinning forever with
 * no way out. Menu is the longest because its own budget is 25 s (netlify/functions/menu.ts);
 * this is the outer limit for when even that doesn't answer.
 */
export const TIMEOUTS = { health: 8_000, search: 20_000, analyze: 30_000, menu: 35_000 } as const;

/** Thrown when the caller cancelled on purpose. Callers should swallow it, not show it. */
export class Cancelled extends Error {
  constructor() {
    super("Request cancelled");
    this.name = "Cancelled";
  }
}

interface Options extends RequestInit {
  timeoutMs: number;
}

async function call<T>(path: string, { timeoutMs, signal, ...init }: Options): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetch(path, { ...init, signal: combined, headers: { "content-type": "application/json", ...init.headers } });
  } catch {
    if (signal?.aborted) throw new Cancelled();
    if (timeout.aborted) throw new Error("That took too long. Check your connection and try again.");
    throw new Error("You're offline, or the server can't be reached.");
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body as ApiError | null;
    // A 429's detail already says what happened and when to retry; the prefix would just repeat it.
    if (res.status === 429 && err?.detail) throw new Error(err.detail);
    throw new Error(err?.detail ? `${err.error}: ${err.detail}` : (err?.error ?? `Request failed (${res.status})`));
  }
  return body as T;
}

export const api = {
  health: (signal?: AbortSignal) => call<HealthResponse>("/api/health", { timeoutMs: TIMEOUTS.health, signal }),

  search: (req: SearchRequest, signal?: AbortSignal) =>
    call<SearchResponse>("/api/search", { method: "POST", body: JSON.stringify(req), timeoutMs: TIMEOUTS.search, signal }),

  analyze: (req: AnalyzeRequest, signal?: AbortSignal) =>
    call<ReviewAnalysis>("/api/analyze", { method: "POST", body: JSON.stringify(req), timeoutMs: TIMEOUTS.analyze, signal }),

  menu: (method: MenuMethod, req: MenuRequest, signal?: AbortSignal) =>
    call<MenuResult>(`/api/menu?method=${method}`, {
      method: "POST",
      body: JSON.stringify(req),
      timeoutMs: TIMEOUTS.menu,
      signal,
    }),
};
