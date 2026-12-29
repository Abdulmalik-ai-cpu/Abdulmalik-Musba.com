import {
  getAnalyticsSummary,
  getDefaultPool,
  getIntegration,
} from '@portfolio/database';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Analytics',
  robots: { index: false, follow: false },
};

/**
 * First-party analytics (§42). A switched-off adapter shows an unavailable panel, not a screen
 * of zeroes that could be mistaken for real traffic.
 */
export default async function AnalyticsPage() {
  const db = getDefaultPool();
  const integration = await getIntegration(db, 'ANALYTICS');

  if (!integration?.isEnabled) {
    return (
      <>
        <section>
          <p className="small">
            <Link href="/admin">Dashboard</Link> / Analytics
          </p>
          <h1>Analytics</h1>
        </section>
        <section className="panel" role="status">
          <h2>Analytics is not connected</h2>
          <p>
            First-party analytics is switched off, so there is no data to show. The public site
            sends no analytics events while it is off.
          </p>
          <p>
            <Link className="button" href="/admin/integrations">
              Open integrations
            </Link>
          </p>
        </section>
      </>
    );
  }

  const summary = await getAnalyticsSummary(db, 30);
  const hasData = summary.pageViews > 0;

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Analytics
        </p>
        <h1>Analytics</h1>
        <p className="muted">
          Last {summary.rangeDays} days, counted from first-party page-view events. No cookies and
          no raw IP addresses are stored; visitors are daily hashes.
        </p>
      </section>

      <section className="panel" aria-label="Totals">
        <div className="panel-grid">
          <div className="metric">
            <span className="small muted">Page views</span>
            <strong>{summary.pageViews}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Visitors</span>
            <strong>{summary.visitors}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Contact messages</span>
            <strong>{summary.contactConversions}</strong>
          </div>
        </div>
        {!hasData ? (
          <p className="notice" role="status">
            Analytics is connected, but no page-view event has been recorded yet.
          </p>
        ) : null}
      </section>

      <section className="panel" aria-labelledby="pages-heading">
        <h2 id="pages-heading">Most viewed pages</h2>
        {summary.popularPages.length === 0 ? (
          <p className="muted">No page views recorded.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Path</th>
                <th scope="col">Views</th>
              </tr>
            </thead>
            <tbody>
              {summary.popularPages.map((row) => (
                <tr key={row.path}>
                  <td>{row.path}</td>
                  <td>{row.views}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel" aria-labelledby="sources-heading">
        <h2 id="sources-heading">Traffic sources</h2>
        {summary.sources.length === 0 ? (
          <p className="muted">No referrer data recorded.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Views</th>
              </tr>
            </thead>
            <tbody>
              {summary.sources.map((row) => (
                <tr key={row.host}>
                  <td>{row.host}</td>
                  <td>{row.views}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
