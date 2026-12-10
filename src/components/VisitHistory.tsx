import { useState } from "react";
import type { Visit } from "../../shared/types";

/**
 * What Bhook remembers, and the way to end it. Visit history is personal location data,
 * so it says plainly that it never leaves the device and clears in one step (spec 05).
 */
export function VisitHistory({ visits, onClear }: { visits: Visit[]; onClear(): void }) {
  const [confirming, setConfirming] = useState(false);

  if (visits.length === 0) return null;

  const rated = visits.filter((v) => v.verdict).length;

  return (
    <section className="panel history" aria-labelledby="history">
      <h2 id="history">What Bhook remembers</h2>
      <p className="muted">
        {visits.length} {visits.length === 1 ? "visit" : "visits"}
        {rated > 0 && `, ${rated} rated`}. Kept on this device only, and used to rank your results.
      </p>

      {confirming ? (
        <>
          <p>Clear every visit? Your results go back to being ranked on reviews alone.</p>
          <div className="prompt__answers">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                onClear();
                setConfirming(false);
              }}
            >
              Clear history
            </button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="link" onClick={() => setConfirming(true)}>
          Clear history
        </button>
      )}
    </section>
  );
}
