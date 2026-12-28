import {
  DatabaseNotConfiguredError,
  checkDatabaseHealth,
  getDefaultPool,
} from '@portfolio/database';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Foundation status',
  robots: { index: false, follow: false },
};

interface TableCount {
  label: string;
  count: number;
}

async function loadFoundationStatus(): Promise<
  | { configured: false }
  | { configured: true; error: string }
  | {
      configured: true;
      migrations: { applied: number; schemaReady: boolean };
      counts: TableCount[];
    }
> {
  try {
    const db = getDefaultPool();
    const health = await checkDatabaseHealth(db);
    const result = await db.query<{
      person: number;
      education: number;
      experience: number;
      research_project: number;
      project: number;
      publication: number;
      skill: number;
      achievement: number;
      article: number;
      media_asset: number;
      document: number;
    }>(`
      select
        (select count(*) from person)::int as person,
        (select count(*) from education)::int as education,
        (select count(*) from experience)::int as experience,
        (select count(*) from research_project)::int as research_project,
        (select count(*) from project)::int as project,
        (select count(*) from publication)::int as publication,
        (select count(*) from skill)::int as skill,
        (select count(*) from achievement)::int as achievement,
        (select count(*) from article)::int as article,
        (select count(*) from media_asset)::int as media_asset,
        (select count(*) from document)::int as document
    `);

    const row = result.rows[0];
    const counts: TableCount[] = row
      ? [
          { label: 'Identity records', count: row.person },
          { label: 'Education records', count: row.education },
          { label: 'Experience records', count: row.experience },
          { label: 'Research projects', count: row.research_project },
          { label: 'Projects', count: row.project },
          { label: 'Publications', count: row.publication },
          { label: 'Skills', count: row.skill },
          { label: 'Achievements', count: row.achievement },
          { label: 'Articles', count: row.article },
          { label: 'Media assets', count: row.media_asset },
          { label: 'Documents', count: row.document },
        ]
      : [];

    return {
      configured: true,
      migrations: { applied: health.appliedMigrations, schemaReady: health.schemaReady },
      counts,
    };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return { configured: false };
    }
    return { configured: true, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Temporary foundation diagnostic (Group A). It reports real database state and is replaced by
 * the authenticated Super Admin Portal in Groups B and C.
 */
export default async function AdminFoundationPage() {
  const status = await loadFoundationStatus();

  if (!status.configured) {
    return (
      <section>
        <h1>Foundation status</h1>
        <p className="status-bad">Database not configured</p>
        <p className="muted">Set DATABASE_URL before enabling the admin area.</p>
      </section>
    );
  }

  if ('error' in status) {
    return (
      <section>
        <h1>Foundation status</h1>
        <p className="status-bad">Database unreachable</p>
        <p className="muted">{status.error}</p>
      </section>
    );
  }

  return (
    <section>
      <h1>Foundation status</h1>
      <p className="muted">
        Real state of the content database. This page is a temporary diagnostic surface and is not
        the Super Admin Portal.
      </p>

      <h2>Schema</h2>
      <p>
        <span className={status.migrations.schemaReady ? 'status-ok' : 'status-bad'}>
          {status.migrations.applied} migrations applied
        </span>
      </p>

      <h2>Records</h2>
      <table className="data-table">
        <caption
          className="small muted"
          style={{ textAlign: 'left', paddingBottom: 'var(--space-xs)' }}
        >
          Row counts, including drafts and archived records
        </caption>
        <thead>
          <tr>
            <th scope="col">Entity</th>
            <th scope="col">Rows</th>
          </tr>
        </thead>
        <tbody>
          {status.counts.map((entry) => (
            <tr key={entry.label}>
              <td>{entry.label}</td>
              <td>{entry.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
