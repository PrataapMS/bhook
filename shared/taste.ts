// How your own visit history changes the order, per docs/specs/05-personalisation.md.
//
// Three rules hold this together:
//
//   1. the adjustment is additive, applied after the weighted score, and kept in
//      `score.taste`, so it's always visible and always tunable;
//   2. every adjustment that moves a place carries a reason shown on the card, because an
//      unexplained reshuffle just looks broken;
//   3. it runs on the device. Visit history is personal location data and never leaves it.
import type { RankedPlace, Visit } from "./types";

/** Bounded on purpose: taste nudges the order, it doesn't replace the ranking. */
export const TASTE = {
  /** Enough to drop a place out of the top 3 from almost anywhere. */
  disliked: -0.25,
  liked: 0.05,
  favouriteCuisine: 0.03,
  somethingNew: 0.04,
} as const;

/** How many 👍 for a cuisine before it counts as one of yours. */
export const FAVOURITE_AFTER = 2;

/** The top 3 keeps a slot for a place you haven't been to. */
export const NEW_SLOT = 3;

export interface TasteProfile {
  /** Place IDs whose most recent verdict was 👎. */
  disliked: Set<string>;
  /** Place IDs whose most recent verdict was 👍. */
  liked: Set<string>;
  /** Cuisines you've given at least FAVOURITE_AFTER 👍. */
  favouriteCuisines: Set<string>;
  /** Every place ID you've been to, rated or not. */
  visited: Set<string>;
}

export const emptyProfile = (): TasteProfile => ({
  disliked: new Set(),
  liked: new Set(),
  favouriteCuisines: new Set(),
  visited: new Set(),
});

/**
 * Folds the visit log into the four sets ranking needs. The most recent verdict for a
 * place wins, so changing your mind about somewhere actually takes effect.
 */
export function tasteProfile(visits: Visit[]): TasteProfile {
  const profile = emptyProfile();
  const cuisineLikes = new Map<string, number>();

  const inOrder = [...visits].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const visit of inOrder) {
    profile.visited.add(visit.placeId);
    if (!visit.verdict) continue;

    if (visit.verdict === "up") {
      profile.liked.add(visit.placeId);
      profile.disliked.delete(visit.placeId);
      const cuisine = visit.cuisine.trim().toLowerCase();
      if (cuisine) cuisineLikes.set(cuisine, (cuisineLikes.get(cuisine) ?? 0) + 1);
    } else {
      profile.disliked.add(visit.placeId);
      profile.liked.delete(visit.placeId);
    }
  }

  for (const [cuisine, likes] of cuisineLikes) {
    if (likes >= FAVOURITE_AFTER) profile.favouriteCuisines.add(cuisine);
  }
  return profile;
}

/** The adjustment for one place, with the reason to show for it. */
export function tasteFor(place: RankedPlace, profile: TasteProfile, searchedFor: string): { delta: number; reason?: string } {
  if (profile.disliked.has(place.id)) return { delta: TASTE.disliked, reason: "You didn't enjoy this last time" };

  let delta = 0;
  let reason: string | undefined;
  if (profile.liked.has(place.id)) {
    delta += TASTE.liked;
    reason = "You liked this";
  }
  // The cuisine boost is deliberately silent: it's too small to need explaining, and
  // "you like biryani" on a biryani search would be noise.
  if (profile.favouriteCuisines.has(searchedFor.trim().toLowerCase())) delta += TASTE.favouriteCuisine;

  return { delta, reason };
}

const withTaste = (place: RankedPlace, delta: number, reason?: string): RankedPlace => ({
  ...place,
  score: { ...place.score, taste: delta, total: place.score.total + delta },
  reasons: reason ? [reason, ...place.reasons].slice(0, 4) : place.reasons,
});

/**
 * Applies the profile to a ranked list and re-sorts it.
 *
 * Then the one structural rule: the top 3 always holds a place you haven't been to, so the
 * app can't narrow into the same handful of restaurants. Only the best unvisited place is
 * boosted, and only if the top 3 has none already.
 */
export function applyTaste(places: RankedPlace[], profile: TasteProfile, searchedFor: string): RankedPlace[] {
  const adjusted = places
    .map((place) => {
      const { delta, reason } = tasteFor(place, profile, searchedFor);
      return delta === 0 ? place : withTaste(place, delta, reason);
    })
    .sort((a, b) => b.score.total - a.score.total);

  if (adjusted.slice(0, NEW_SLOT).some((p) => !profile.visited.has(p.id))) return adjusted;

  const newcomer = adjusted.find((p) => !profile.visited.has(p.id));
  if (!newcomer) return adjusted;

  const promoted = withTaste(
    { ...newcomer, score: { ...newcomer.score, total: newcomer.score.total - newcomer.score.taste } },
    newcomer.score.taste + TASTE.somethingNew,
    "Somewhere new",
  );
  const rest = adjusted.filter((p) => p.id !== newcomer.id);
  return [...rest.slice(0, NEW_SLOT - 1), promoted, ...rest.slice(NEW_SLOT - 1)];
}
