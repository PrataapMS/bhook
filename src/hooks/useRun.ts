import { useMemo, useRef } from "react";

/**
 * One cancellation scope per set of results. Starting a new search, or going back to the
 * form, cancels every summary and menu lookup still running for the results being replaced,
 * so nothing writes into a screen the person has already left.
 */
export interface Run {
  /** Cancels the previous scope and opens a new one. */
  start(): AbortController;
  /** Cancels the current scope without opening another. */
  cancel(): void;
  /** The signal in-flight requests should carry, if a scope is open. */
  signal(): AbortSignal | undefined;
  /** False once a newer scope has taken over, so stale work can bow out quietly. */
  isCurrent(controller: AbortController): boolean;
}

export function useRun(): Run {
  const ref = useRef<AbortController | null>(null);

  return useMemo<Run>(
    () => ({
      start() {
        ref.current?.abort();
        const controller = new AbortController();
        ref.current = controller;
        return controller;
      },
      cancel() {
        ref.current?.abort();
        ref.current = null;
      },
      signal: () => ref.current?.signal,
      isCurrent: (controller) => ref.current === controller,
    }),
    [],
  );
}
