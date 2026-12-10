import { useEffect, useRef } from "react";
import type { HealthResponse, RankedPlace, SearchResponse } from "../../shared/types";
import { type AnalysisState, type MenuState, PlaceCard } from "./PlaceCard";

interface Props {
  result: SearchResponse;
  places: RankedPlace[];
  dish: string;
  radiusKm: number;
  health: HealthResponse | null;
  activeModel?: string;
  canRerank: boolean;
  analysisFor(placeId: string): AnalysisState;
  menuFor(placeId: string): MenuState;
  onChangeSearch(): void;
  onRerank(): void;
  onAnalyze(place: RankedPlace): void;
  onMenu(place: RankedPlace): void;
  onDirections(place: RankedPlace): void;
  onChooseModel(slug: string): void;
}

function title(places: RankedPlace[], dish: string, radiusKm: number): string {
  if (places.length === 0) return `Nothing matched within ${radiusKm} km`;
  return `${places.length} ${places.length === 1 ? "place" : "places"} for ${dish || "a good meal"}`;
}

export function Results(props: Props) {
  const { result, places, health, activeModel } = props;
  const headingRef = useRef<HTMLElement>(null);

  // Move focus to the results when a search lands, so a screen reader doesn't stay
  // parked on the button that has just disappeared.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="page">
      <header className="topbar">
        <button type="button" className="link" onClick={props.onChangeSearch}>
          Change search
        </button>
        <span className="wordmark wordmark--small">Bhook</span>
      </header>

      <section ref={headingRef} tabIndex={-1} className="results" aria-labelledby="results-title">
        <h1 id="results-title" className="results__title">
          {title(places, props.dish, props.radiusKm)}
        </h1>
        <p className="muted">Near {result.center.label ?? "you"}. Best match first.</p>
        {result.mock && <p className="notice">Demo data. Add a Google Places key to see real restaurants.</p>}
        {props.canRerank && (
          <button type="button" className="btn btn--wide" onClick={props.onRerank}>
            Re-rank with review insights
          </button>
        )}

        {places.length === 0 ? (
          <div className="empty">
            <p>Try a wider distance, a different cuisine, or "Any" budget.</p>
            <button type="button" className="btn btn--primary" onClick={props.onChangeSearch}>
              Change search
            </button>
          </div>
        ) : (
          <ol className="list">
            {places.map((place, i) => (
              <li key={place.id}>
                <PlaceCard
                  place={place}
                  rank={i + 1}
                  analysis={props.analysisFor(place.id)}
                  menu={props.menuFor(place.id)}
                  onAnalyze={() => props.onAnalyze(place)}
                  onMenu={() => props.onMenu(place)}
                  onDirections={() => props.onDirections(place)}
                />
              </li>
            ))}
          </ol>
        )}
      </section>

      <footer className="footer">
        <p>Places data from Google Maps. Review summaries and menus are AI-extracted and can be wrong; check the source.</p>
        {health && health.models.allowed.length > 1 && (
          <label className="field field--inline">
            <span>Summary model</span>
            <select value={activeModel} onChange={(e) => props.onChooseModel(e.target.value)}>
              {health.models.allowed.map((slug) => (
                <option key={slug} value={slug}>
                  {slug}
                </option>
              ))}
            </select>
          </label>
        )}
      </footer>
    </main>
  );
}
