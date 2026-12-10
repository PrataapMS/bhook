import { useState } from "react";
import type { Budget, Diet, LatLng, Meal, SearchRequest } from "../../shared/types";
import { defaultMeal } from "../options";

export type LocState =
  | { status: "none" }
  | { status: "locating" }
  | { status: "ok"; pos: LatLng }
  | { status: "error"; message: string };

/** Everything the search form holds, plus the two things derived from it. */
export interface Criteria {
  loc: LocState;
  area: string;
  cuisine: string;
  customDish: string;
  meal: Meal;
  budget: Budget;
  diet: Diet;
  radiusKm: number;

  setArea(value: string): void;
  setCuisine(value: string): void;
  setCustomDish(value: string): void;
  setMeal(value: Meal): void;
  setBudget(value: Budget): void;
  setDiet(value: Diet): void;
  setRadiusKm(value: number): void;
  locate(): void;

  /** What the person is after: a typed dish wins over the cuisine chips. */
  dish: string;
  /** False until there's somewhere to search from. */
  ready: boolean;
  toRequest(): SearchRequest;
}

export function useCriteria(): Criteria {
  const [loc, setLoc] = useState<LocState>({ status: "none" });
  const [area, setArea] = useState("");
  const [cuisine, setCuisine] = useState("Biryani");
  const [customDish, setCustomDish] = useState("");
  const [meal, setMeal] = useState<Meal>(defaultMeal());
  const [budget, setBudget] = useState<Budget>("mid");
  const [diet, setDiet] = useState<Diet>("any");
  const [radiusKm, setRadiusKm] = useState(3);

  function locate() {
    if (!("geolocation" in navigator)) {
      setLoc({ status: "error", message: "This browser can't share location. Type an area instead." });
      return;
    }
    setLoc({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (p) => setLoc({ status: "ok", pos: { lat: p.coords.latitude, lng: p.coords.longitude } }),
      (e) =>
        setLoc({
          status: "error",
          message:
            e.code === e.PERMISSION_DENIED
              ? "Location is blocked for this site. Allow it in browser settings, or type an area."
              : "Couldn't get your location. Type an area instead.",
        }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  /** Typing an area means that's where you want to look, so a stale GPS fix stops winning. */
  function changeArea(value: string) {
    setArea(value);
    if (loc.status === "ok") setLoc({ status: "none" });
  }

  /** Picking a cuisine chip clears a typed dish, so only one of them is ever in play. */
  function chooseCuisine(value: string) {
    setCuisine(value);
    setCustomDish("");
  }

  const dish = customDish.trim() || cuisine;

  return {
    loc,
    area,
    cuisine,
    customDish,
    meal,
    budget,
    diet,
    radiusKm,
    setArea: changeArea,
    setCuisine: chooseCuisine,
    setCustomDish,
    setMeal,
    setBudget,
    setDiet,
    setRadiusKm,
    locate,
    dish,
    ready: loc.status === "ok" || area.trim().length > 1,
    toRequest: () => ({
      location: loc.status === "ok" ? loc.pos : undefined,
      area: loc.status === "ok" ? undefined : area.trim(),
      cuisine: dish,
      meal,
      budget,
      diet,
      radiusKm,
    }),
  };
}
