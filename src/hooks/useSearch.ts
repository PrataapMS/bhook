import { useEffect, useRef, useState } from "react";
import { withSentiment } from "../../shared/ranking";
import { applyTaste, emptyProfile, type TasteProfile } from "../../shared/taste";
import type { RankedPlace, SearchResponse } from "../../shared/types";
import { api, Cancelled } from "../api";
import type { Criteria } from "./useCriteria";
import type { Run } from "./useRun";

/**
 * The results session: what was found, in what order, and how to leave it.
 *
 * The results screen is state rather than a route, so this also pushes one history entry
 * for it. Without that, Back on a phone would leave the app instead of returning to the
 * form. A second search replaces the results without stacking another entry.
 */
interface Options {
  run: Run;
  criteria: Criteria;
  /** Your visit history, applied on the device after the server's ranking. */
  taste?: TasteProfile;
}

export function useSearch({ run, criteria, taste = emptyProfile() }: Options) {
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [places, setPlaces] = useState<RankedPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    // Only refs and setters here, so the listener is registered once and never goes stale.
    function onPopState() {
      pushedRef.current = false;
      run.cancel();
      setResult(null);
      // Going back mid-search cancels it, so the spinner must not be left running.
      setSearching(false);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [run]);

  /** Runs the search and hands back the response, or null if it failed or was replaced. */
  async function search(): Promise<SearchResponse | null> {
    const controller = run.start();
    setSearching(true);
    setError(null);
    // Pushed before the request, not after it: the waiting screen is already on-screen,
    // so Back has to lead somewhere, and leaving cancels the search.
    if (!pushedRef.current) {
      window.history.pushState({ bhook: "results" }, "");
      pushedRef.current = true;
    }

    try {
      const response = await api.search(criteria.toRequest(), controller.signal);
      setResult(response);
      setPlaces(applyTaste(response.results, taste, criteria.dish));
      return response;
    } catch (e) {
      if (e instanceof Cancelled) return null;
      setError((e as Error).message);
      // Nothing came back, so the form is where the person belongs: unwind the entry too.
      if (pushedRef.current) window.history.back();
      return null;
    } finally {
      // A newer search has already taken over the spinner; don't clear it from under it.
      if (run.isCurrent(controller)) setSearching(false);
    }
  }

  /** Goes back through history so the Back button and the on-screen button agree. */
  function changeSearch() {
    if (pushedRef.current) {
      window.history.back();
      return;
    }
    run.cancel();
    setResult(null);
  }

  /** Re-scores one place once its reviews have been read. Order on screen doesn't move yet. */
  function applySentiment(placeId: string, sentiment: number) {
    setPlaces((list) => list.map((p) => (p.id === placeId ? withSentiment(p, sentiment) : p)));
  }

  // Offer a re-rank rather than reshuffling cards under someone who is reading them.
  const byScore = [...places].sort((a, b) => b.score.total - a.score.total);
  const reorder = () => setPlaces(byScore);
  const orderChanged = byScore.some((p, i) => p.id !== places[i].id);

  return { result, places, searching, error, search, changeSearch, applySentiment, reorder, orderChanged };
}
