import type { ReactNode } from "react";
import type { Criteria } from "../hooks/useCriteria";
import { BUDGETS, CUISINES, DIETS, MEALS, RADII } from "../options";
import { ChipGroup } from "./ChipGroup";

interface Props {
  criteria: Criteria;
  searching: boolean;
  error: string | null;
  onSearch(): void;
  /** The "how was it?" card, when there's a visit worth asking about. */
  prompt?: ReactNode;
  /** What Bhook remembers, and the way to clear it. */
  history?: ReactNode;
}

function locateLabel(status: Criteria["loc"]["status"]): string {
  if (status === "locating") return "Finding you…";
  return status === "ok" ? "Using your location" : "Use my location";
}

export function SearchForm({ criteria, searching, error, onSearch, prompt, history }: Props) {
  const { loc } = criteria;

  return (
    <main className="page">
      <header className="hero">
        <span className="wordmark">Bhook</span>
        <p className="hero__line">Tell it what you're craving. It reads the reviews so you don't have to.</p>
      </header>

      {prompt}

      <section className="panel" aria-labelledby="where">
        <h2 id="where">Where are you?</h2>
        <button
          type="button"
          className="btn btn--primary btn--wide"
          onClick={criteria.locate}
          disabled={loc.status === "locating"}
        >
          {locateLabel(loc.status)}
        </button>
        {loc.status === "error" && <p className="error">{loc.message}</p>}
        <label className="field">
          <span>Or type an area</span>
          <input
            value={criteria.area}
            onChange={(e) => criteria.setArea(e.target.value)}
            placeholder="Indiranagar, Bengaluru"
            autoComplete="off"
          />
        </label>
      </section>

      <section className="panel" aria-labelledby="what">
        <h2 id="what">What do you feel like eating?</h2>
        <ChipGroup
          label="Cuisine"
          options={CUISINES}
          value={criteria.customDish ? "__custom" : criteria.cuisine}
          onChange={criteria.setCuisine}
        />
        <label className="field">
          <span>Or name a dish</span>
          <input
            value={criteria.customDish}
            onChange={(e) => criteria.setCustomDish(e.target.value)}
            placeholder="Ghee roast dosa"
            autoComplete="off"
          />
        </label>
        <ChipGroup label="When" options={MEALS} value={criteria.meal} onChange={criteria.setMeal} />
        <ChipGroup label="Budget per person" options={BUDGETS} value={criteria.budget} onChange={criteria.setBudget} />
        <ChipGroup label="Food" options={DIETS} value={criteria.diet} onChange={criteria.setDiet} />
        <ChipGroup label="How far" options={RADII} value={criteria.radiusKm} onChange={criteria.setRadiusKm} />
      </section>

      <div className="cta">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn--primary btn--wide" onClick={onSearch} disabled={!criteria.ready || searching}>
          {searching ? "Searching…" : criteria.ready ? "Find places" : "Add a location to search"}
        </button>
      </div>

      {history}
    </main>
  );
}
