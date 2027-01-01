/**
 * Streamed while a public page renders. Public pages read the database per request so a stale page
 * can never be served, and this placeholder is what makes the click feel immediate (§20).
 */
export default function PublicLoading() {
  return (
    <div className="container" role="status" aria-live="polite">
      <p className="muted">Loading…</p>
      <div className="skeleton skeleton--title" />
      <div className="skeleton skeleton--line" />
      <div className="skeleton skeleton--line" />
      <div className="skeleton skeleton--block" />
    </div>
  );
}
