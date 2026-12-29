import { exportContent, getDefaultPool } from '@portfolio/database';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Content export',
  robots: { index: false, follow: false },
};

/**
 * The owner's portable copy (§69, §70). Counts are read from the same export the download
 * returns; the page never claims a table exists when the export would omit it.
 */
export default async function ContentExportPage() {
  const exported = await exportContent(getDefaultPool());
  const populated = Object.entries(exported.counts).filter(([, count]) => count > 0);

  return (
    <>
      <section>
        <p className="small muted">
          <Link href="/admin">Dashboard</Link> / Content export
        </p>
        <h1>Content export</h1>
        <p className="muted">
          Download a structured JSON copy of the portfolio: content, relationships, media metadata,
          publication history and schema versions. Administrative accounts, contact messages,
          analytics and error logs are deliberately excluded.
        </p>
      </section>

      <section className="panel" aria-labelledby="download-heading">
        <h2 id="download-heading">Download</h2>
        <p>
          <a className="button" href="/api/v1/admin/export?format=json" download>
            Download portfolio export (JSON)
          </a>
        </p>
        <p className="small muted">
          Exported {new Date(exported.exportedAt).toLocaleString('en-GB')}. Binary media files are
          not inside the JSON; back up the storage bucket separately.
        </p>
      </section>

      <section className="panel" aria-labelledby="counts-heading">
        <h2 id="counts-heading">Included rows</h2>
        {populated.length === 0 ? (
          <p className="muted">No content has been created yet; the export is still valid.</p>
        ) : (
          <dl className="definition-list">
            {populated.map(([table, count]) => (
              <div key={table}>
                <dt>{table.replaceAll('_', ' ')}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="panel" aria-labelledby="restore-heading">
        <h2 id="restore-heading">Restoring elsewhere</h2>
        <p className="small">
          The JSON carries table-shaped rows and schema migration versions. A future import must
          validate those rows against the current schema before writing them; see{' '}
          <code>docs/operations/content-portability.md</code>. The database dump from{' '}
          <code>npm run ops:backup</code> remains the exact restore format.
        </p>
      </section>
    </>
  );
}
