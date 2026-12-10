// Your visit history, on this device only. Google's place content is never kept: a visit
// holds the place ID, the name you saw, what you were looking for, and your own verdict
// (docs/specs/05-personalisation.md and 06). Nothing here leaves the browser.
import type { Budget, RankedPlace, Visit } from "../shared/types";
import { storage } from "./storage";

const KEY = "bhook:visits";

/** Plenty for a taste profile, and small enough to parse on every launch. */
export const MAX_VISITS = 300;

/** How long after tapping Directions it's fair to ask how the meal went. */
export const ASK_AFTER_MS = 45 * 60 * 1000;

export function readVisits(): Visit[] {
  const raw = storage.get(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Visit[]).filter((v) => v?.placeId && v.at) : [];
  } catch {
    return [];
  }
}

export function writeVisits(visits: Visit[]): Visit[] {
  const trimmed = visits.slice(-MAX_VISITS);
  storage.set(KEY, JSON.stringify(trimmed));
  return trimmed;
}

export function clearVisits(): Visit[] {
  storage.set(KEY, "[]");
  return [];
}

/**
 * Logs a visit when Directions is tapped. Tapping twice for the same place in one sitting
 * is one visit, not two, so a second look at the map doesn't skew the history.
 */
export function recordVisit(
  visits: Visit[],
  place: RankedPlace,
  cuisine: string,
  priceBand: Budget,
  now = Date.now(),
): Visit[] {
  const recent = visits.find((v) => v.placeId === place.id && now - Date.parse(v.at) < ASK_AFTER_MS);
  if (recent) return visits;

  const at = new Date(now).toISOString();
  return writeVisits([...visits, { id: `${place.id}:${at}`, placeId: place.id, name: place.name, cuisine, priceBand, at }]);
}

/** The oldest visit that's ripe to ask about, or null when there's nothing to ask. */
export function pendingVisit(visits: Visit[], now = Date.now()): Visit | null {
  return visits.find((v) => !v.verdict && !v.dismissed && now - Date.parse(v.at) >= ASK_AFTER_MS) ?? null;
}

export function answerVisit(visits: Visit[], id: string, verdict: "up" | "down", dish?: string): Visit[] {
  return writeVisits(visits.map((v) => (v.id === id ? { ...v, verdict, dish: dish?.trim() || undefined } : v)));
}

/** Waved away: recorded so the same visit is never asked about again. */
export function dismissVisit(visits: Visit[], id: string): Visit[] {
  return writeVisits(visits.map((v) => (v.id === id ? { ...v, dismissed: true } : v)));
}
