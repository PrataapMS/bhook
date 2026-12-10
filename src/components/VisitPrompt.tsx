import { useState } from "react";
import type { Visit } from "../../shared/types";

interface Props {
  visit: Visit;
  onAnswer(id: string, verdict: "up" | "down", dish?: string): void;
  onDismiss(id: string): void;
}

/**
 * Asked once, a while after you tapped Directions. One question, two buttons, and a dish
 * you can skip: anything longer and nobody answers it twice.
 */
export function VisitPrompt({ visit, onAnswer, onDismiss }: Props) {
  const [dish, setDish] = useState("");

  return (
    <section className="panel prompt" aria-labelledby="visit-prompt">
      <h2 id="visit-prompt">How was {visit.name}?</h2>
      <label className="field">
        <span>What did you have? (optional)</span>
        <input value={dish} onChange={(e) => setDish(e.target.value)} placeholder="Boneless biryani" autoComplete="off" />
      </label>
      <div className="prompt__answers">
        <button type="button" className="btn btn--primary" onClick={() => onAnswer(visit.id, "up", dish)}>
          <span aria-hidden>👍</span> Good
        </button>
        <button type="button" className="btn" onClick={() => onAnswer(visit.id, "down", dish)}>
          <span aria-hidden>👎</span> Not again
        </button>
      </div>
      <button type="button" className="link" onClick={() => onDismiss(visit.id)}>
        I didn't go
      </button>
    </section>
  );
}
