/**
 * Shown the instant a search starts, so the screen has structure long before Google and the
 * summaries answer. The shapes match a real card's, so nothing jumps when results land.
 */
export function ResultsSkeleton({ count, onCancel }: { count: number; onCancel(): void }) {
  return (
    <main className="page">
      <header className="topbar">
        <button type="button" className="link" onClick={onCancel}>
          Change search
        </button>
        <span className="wordmark wordmark--small">Bhook</span>
      </header>

      <section className="results">
        <h1 className="results__title">Finding places…</h1>
        <p className="muted" role="status">
          Looking at what's nearby, then reading the reviews.
        </p>

        <ol className="list" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity of their own.
            <li key={i}>
              <article className="slip slip--ghost">
                <div className="ghost ghost--title" />
                <div className="ghost ghost--line" />
                <div className="ghost ghost--facts" />
                <div className="ghost ghost--line" />
                <div className="ghost ghost--line ghost--short" />
              </article>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
