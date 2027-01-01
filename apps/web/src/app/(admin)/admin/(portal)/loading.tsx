/**
 * Shown while a portal page renders on the server. Without it a click on a sidebar link leaves the
 * previous page frozen until the database answers, which is what makes navigation feel slow.
 */
export default function PortalLoading() {
  return (
    <div className="admin-stack" role="status" aria-live="polite">
      <p className="muted">Loading…</p>
      <div className="skeleton skeleton--title" />
      <div className="skeleton skeleton--line" />
      <div className="skeleton skeleton--line" />
      <div className="skeleton skeleton--block" />
    </div>
  );
}
