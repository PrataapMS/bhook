import { useState } from "react";
import type { Budget, RankedPlace, Visit } from "../../shared/types";
import * as store from "../visits";

/**
 * Your visit history and the one question it asks. Everything stays on this device;
 * the hook is the only thing that writes to the store.
 */
export function useVisits(now: () => number = Date.now) {
  const [visits, setVisits] = useState<Visit[]>(store.readVisits);
  // Asked once per launch: answering or waving it away shouldn't immediately raise the next.
  const [asked, setAsked] = useState<Visit | null>(() => store.pendingVisit(store.readVisits(), now()));

  return {
    visits,
    /** The visit being asked about, or null when there's nothing to ask. */
    asked,
    record: (place: RankedPlace, cuisine: string, priceBand: Budget) =>
      setVisits((list) => store.recordVisit(list, place, cuisine, priceBand, now())),
    answer: (id: string, verdict: "up" | "down", dish?: string) => {
      setVisits((list) => store.answerVisit(list, id, verdict, dish));
      setAsked(null);
    },
    dismiss: (id: string) => {
      setVisits((list) => store.dismissVisit(list, id));
      setAsked(null);
    },
    clear: () => setVisits(store.clearVisits()),
  };
}
