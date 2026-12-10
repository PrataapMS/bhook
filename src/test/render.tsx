import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach } from "vitest";
import type { Place, RankedPlace, ReviewAnalysis, SearchResponse } from "../../shared/types";

afterEach(cleanup);

/** Renders and returns a user-event instance bound to the same document. */
export function renderWithUser(ui: React.ReactElement) {
  return { user: userEvent.setup(), ...render(ui) };
}

export function makePlace(over: Partial<RankedPlace> = {}): RankedPlace {
  const base: Place = {
    id: "p1",
    name: "Meghana Foods",
    address: "Residency Road, Bengaluru",
    lat: 12.97,
    lng: 77.6,
    rating: 4.4,
    reviewCount: 4200,
    priceLevel: "PRICE_LEVEL_MODERATE",
    openNow: true,
    mapsUri: "https://maps.google.com/?cid=1",
    category: "Biryani restaurant",
    reviews: [{ rating: 5, text: "The boneless biryani is the one to get.", author: "A", when: "a week ago" }],
  };
  return {
    ...base,
    distanceKm: 0.8,
    score: {
      adjustedRating: 4.3,
      quality: 0.8,
      relevance: 1,
      proximity: 0.7,
      priceFit: 1,
      sentiment: 0.5,
      taste: 0,
      total: 0.8,
    },
    reasons: ["Only 800 m away"],
    ...over,
  };
}

export function makeSearchResponse(over: Partial<SearchResponse> = {}): SearchResponse {
  return {
    center: { lat: 12.97, lng: 77.6, label: "Residency Road" },
    query: "biryani restaurant",
    results: [makePlace()],
    mock: false,
    ...over,
  };
}

export function makeAnalysis(over: Partial<ReviewAnalysis> = {}): ReviewAnalysis {
  return {
    verdict: "Reliable biryani, go at off-peak hours.",
    pros: ["Generous portions"],
    cons: ["Long waits on weekends"],
    mustOrder: ["Boneless chicken biryani"],
    redFlags: [],
    sentiment: 0.8,
    trend: "steady",
    model: "test/model",
    mock: false,
    ...over,
  };
}
