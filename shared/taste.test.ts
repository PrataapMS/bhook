import { describe, expect, it } from "vitest";
import { applyTaste, emptyProfile, FAVOURITE_AFTER, NEW_SLOT, TASTE, tasteFor, tasteProfile } from "./taste";
import type { RankedPlace, Visit } from "./types";

let clock = Date.parse("2026-01-01T12:00:00.000Z");
/** Each call is later than the last, so "most recent verdict wins" is actually exercised. */
function visit(over: Partial<Visit> = {}): Visit {
  clock += 60_000;
  const at = new Date(clock).toISOString();
  return { id: `${over.placeId ?? "p1"}:${at}`, placeId: "p1", name: "A", cuisine: "Biryani", priceBand: "mid", at, ...over };
}

function place(id: string, total: number): RankedPlace {
  return {
    id,
    name: id,
    address: "",
    lat: 0,
    lng: 0,
    rating: 4.2,
    reviewCount: 500,
    reviews: [],
    distanceKm: 1,
    reasons: [],
    score: { adjustedRating: 4.2, quality: 0.8, relevance: 0.8, proximity: 0.8, priceFit: 1, sentiment: 0.5, taste: 0, total },
  };
}

const ids = (places: RankedPlace[]) => places.map((p) => p.id);

describe("tasteProfile", () => {
  it("is empty for someone who has never been anywhere", () => {
    const profile = tasteProfile([]);
    expect(profile.visited.size + profile.liked.size + profile.disliked.size).toBe(0);
  });

  it("counts a place as visited even when it was never rated", () => {
    const profile = tasteProfile([visit({ placeId: "a" })]);
    expect(profile.visited.has("a")).toBe(true);
    expect(profile.liked.has("a")).toBe(false);
  });

  it("lets you change your mind: the most recent verdict wins", () => {
    const profile = tasteProfile([visit({ placeId: "a", verdict: "down" }), visit({ placeId: "a", verdict: "up" })]);
    expect(profile.liked.has("a")).toBe(true);
    expect(profile.disliked.has("a")).toBe(false);
  });

  it("reads visits in time order, not the order they happen to be stored in", () => {
    const first = visit({ placeId: "a", verdict: "up" });
    const second = visit({ placeId: "a", verdict: "down" });
    expect(tasteProfile([second, first]).disliked.has("a")).toBe(true);
  });

  it("takes a cuisine as a favourite only after enough good visits", () => {
    const likes = (n: number) =>
      Array.from({ length: n }, (_, i) => visit({ placeId: `p${i}`, verdict: "up", cuisine: "Biryani" }));
    expect(tasteProfile(likes(FAVOURITE_AFTER - 1)).favouriteCuisines.has("biryani")).toBe(false);
    expect(tasteProfile(likes(FAVOURITE_AFTER)).favouriteCuisines.has("biryani")).toBe(true);
  });

  it("doesn't count a thumbs-down towards a favourite cuisine", () => {
    const profile = tasteProfile([
      visit({ placeId: "a", verdict: "up", cuisine: "Thai" }),
      visit({ placeId: "b", verdict: "down", cuisine: "Thai" }),
    ]);
    expect(profile.favouriteCuisines.has("thai")).toBe(false);
  });
});

describe("tasteFor", () => {
  it("leaves a stranger alone", () => {
    expect(tasteFor(place("a", 0.8), emptyProfile(), "Biryani")).toEqual({ delta: 0, reason: undefined });
  });

  it("penalises somewhere you didn't enjoy, and says why", () => {
    const profile = tasteProfile([visit({ placeId: "a", verdict: "down" })]);
    expect(tasteFor(place("a", 0.8), profile, "Biryani")).toEqual({
      delta: TASTE.disliked,
      reason: "You didn't enjoy this last time",
    });
  });

  it("a thumbs-down outweighs a favourite cuisine", () => {
    const profile = tasteProfile([
      visit({ placeId: "x", verdict: "up", cuisine: "Biryani" }),
      visit({ placeId: "y", verdict: "up", cuisine: "Biryani" }),
      visit({ placeId: "a", verdict: "down", cuisine: "Biryani" }),
    ]);
    expect(tasteFor(place("a", 0.8), profile, "Biryani").delta).toBe(TASTE.disliked);
  });

  it("boosts somewhere you liked, and says why", () => {
    const profile = tasteProfile([visit({ placeId: "a", verdict: "up", cuisine: "Thai" })]);
    expect(tasteFor(place("a", 0.8), profile, "Biryani")).toEqual({ delta: TASTE.liked, reason: "You liked this" });
  });

  it("adds a quiet nudge for a cuisine you keep liking", () => {
    const profile = tasteProfile([
      visit({ placeId: "x", verdict: "up", cuisine: "Biryani" }),
      visit({ placeId: "y", verdict: "up", cuisine: "Biryani" }),
    ]);
    const { delta, reason } = tasteFor(place("a", 0.8), profile, "biryani");
    expect(delta).toBe(TASTE.favouriteCuisine);
    expect(reason).toBeUndefined();
  });
});

describe("applyTaste", () => {
  const places = [place("a", 0.9), place("b", 0.85), place("c", 0.8), place("d", 0.75)];

  it("changes nothing for someone with no history", () => {
    expect(ids(applyTaste(places, emptyProfile(), "Biryani"))).toEqual(["a", "b", "c", "d"]);
  });

  it("drops a place you disliked out of the top 3", () => {
    const profile = tasteProfile([visit({ placeId: "a", verdict: "down" })]);
    const ranked = applyTaste(places, profile, "Biryani");
    expect(ids(ranked).slice(0, 3)).not.toContain("a");
    expect(ranked.find((p) => p.id === "a")?.reasons).toContain("You didn't enjoy this last time");
  });

  it("keeps the adjustment visible in the breakdown instead of baking it in", () => {
    const profile = tasteProfile([visit({ placeId: "a", verdict: "down" })]);
    const a = applyTaste(places, profile, "Biryani").find((p) => p.id === "a")!;
    expect(a.score.taste).toBe(TASTE.disliked);
    expect(a.score.total).toBeCloseTo(0.9 + TASTE.disliked, 10);
  });

  it("lifts a place you liked above a close rival", () => {
    const close = [place("a", 0.9), place("b", 0.88), place("c", 0.8)];
    const profile = tasteProfile([visit({ placeId: "b", verdict: "up", cuisine: "Thai" })]);
    expect(ids(applyTaste(close, profile, "Biryani"))[0]).toBe("b");
  });

  it("is too small to overturn a place that's clearly better", () => {
    const apart = [place("a", 0.9), place("b", 0.6), place("c", 0.5)];
    const profile = tasteProfile([visit({ placeId: "b", verdict: "up", cuisine: "Thai" })]);
    expect(ids(applyTaste(apart, profile, "Biryani"))[0]).toBe("a");
  });

  it("keeps a slot in the top 3 for somewhere you haven't been", () => {
    const profile = tasteProfile([
      visit({ placeId: "a", verdict: "up" }),
      visit({ placeId: "b", verdict: "up" }),
      visit({ placeId: "c", verdict: "up" }),
    ]);
    const ranked = applyTaste(places, profile, "Biryani");
    expect(ids(ranked).slice(0, NEW_SLOT)).toContain("d");
    expect(ranked.find((p) => p.id === "d")?.reasons).toContain("Somewhere new");
  });

  it("doesn't force the slot when the top 3 already has a newcomer", () => {
    const profile = tasteProfile([visit({ placeId: "a", verdict: "up" })]);
    const ranked = applyTaste(places, profile, "Biryani");
    expect(ranked.every((p) => !p.reasons.includes("Somewhere new"))).toBe(true);
  });

  it("says nothing about somewhere new when you've been everywhere", () => {
    const profile = tasteProfile(places.map((p) => visit({ placeId: p.id, verdict: "up" })));
    const ranked = applyTaste(places, profile, "Biryani");
    expect(ranked).toHaveLength(places.length);
    expect(ranked.every((p) => !p.reasons.includes("Somewhere new"))).toBe(true);
  });

  it("promotes the best newcomer, not just any of them", () => {
    const longer = [...places, place("e", 0.7)];
    const profile = tasteProfile([
      visit({ placeId: "a", verdict: "up" }),
      visit({ placeId: "b", verdict: "up" }),
      visit({ placeId: "c", verdict: "up" }),
    ]);
    const top3 = ids(applyTaste(longer, profile, "Biryani")).slice(0, NEW_SLOT);
    expect(top3).toContain("d");
    expect(top3).not.toContain("e");
  });

  it("loses nobody along the way", () => {
    const profile = tasteProfile([
      visit({ placeId: "a", verdict: "up" }),
      visit({ placeId: "b", verdict: "down" }),
      visit({ placeId: "c", verdict: "up" }),
    ]);
    expect(ids(applyTaste(places, profile, "Biryani")).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("doesn't double-count the promotion on top of an existing boost", () => {
    // Thai, so the search for biryani gets no favourite-cuisine nudge muddling the sums.
    const profile = tasteProfile([
      visit({ placeId: "a", verdict: "up", cuisine: "Thai" }),
      visit({ placeId: "b", verdict: "up", cuisine: "Thai" }),
      visit({ placeId: "c", verdict: "up", cuisine: "Thai" }),
    ]);
    const d = applyTaste(places, profile, "Biryani").find((p) => p.id === "d")!;
    expect(d.score.taste).toBe(TASTE.somethingNew);
    expect(d.score.total).toBeCloseTo(0.75 + TASTE.somethingNew, 10);
  });
});
