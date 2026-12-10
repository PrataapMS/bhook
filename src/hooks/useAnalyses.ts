import { useState } from "react";
import type { RankedPlace } from "../../shared/types";
import { cacheKey, readCached, writeCached } from "../analysisCache";
import { api, Cancelled } from "../api";
import type { AnalysisState } from "../components/PlaceCard";
import type { Run } from "./useRun";

interface Options {
  run: Run;
  model?: string;
  /** Lets the ranking re-score a place once its reviews have been read. */
  onSentiment(placeId: string, sentiment: number): void;
}

/** Review summaries, one per place, cached for the session so a repeat search is free. */
export function useAnalyses({ run, model, onSentiment }: Options) {
  const [analyses, setAnalyses] = useState<Record<string, AnalysisState>>({});

  const put = (placeId: string, state: AnalysisState) => setAnalyses((all) => ({ ...all, [placeId]: state }));

  async function summarise(place: RankedPlace) {
    const key = cacheKey(place.id, model ?? "default", place.reviews);
    const cached = readCached(key);
    if (cached) {
      put(place.id, { status: "done", data: cached });
      onSentiment(place.id, cached.sentiment);
      return;
    }

    put(place.id, { status: "loading" });
    try {
      const data = await api.analyze({ placeId: place.id, name: place.name, reviews: place.reviews, model }, run.signal());
      writeCached(key, data);
      put(place.id, { status: "done", data });
      onSentiment(place.id, data.sentiment);
    } catch (e) {
      if (e instanceof Cancelled) return;
      put(place.id, { status: "error", message: (e as Error).message });
    }
  }

  return {
    analyses,
    summarise,
    reset: () => setAnalyses({}),
    stateFor: (placeId: string): AnalysisState => analyses[placeId] ?? { status: "idle" },
    anyLoading: Object.values(analyses).some((a) => a.status === "loading"),
    anyDone: Object.values(analyses).some((a) => a.status === "done"),
  };
}
