import {
  DatabaseNotConfiguredError,
  checkDatabaseHealth,
  countAuditEntries,
  getDefaultPool,
  listAuditEntries,
} from '@portfolio/database';
import { getAdminPageSession } from '@/lib/security/page-session';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dashboard',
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
 * The dashboard shows real state only (§32, §131): the authenticated principal, the schema and
 * row counts, and the most recent audited actions. No sample statistics.
 */
export default async function AdminDashboardPage() {
  const session = await getAdminPageSession();
  if (!session) redirect('/admin/login');

  const [status, auditEntries, auditCount] = await Promise.all([
    loadFoundationStatus(),
    listAuditEntries(getDefaultPool(), { limit: 5 }).catch(() => []),
    countAuditEntries(getDefaultPool()).catch(() => 0),
  ]);

  return (
    <div className="admin-stack">
      <section>
        <h1>Dashboard</h1>
        <p className="muted">
          This portal acts on the same database as the public site. Everything below is read from
          it directly.
        </p>
        <dl className="definition-list">
          <dt>Account</dt>
          <dd>{session.principal.email}</dd>
          <dt>Role</dt>
          <dd>{session.principal.role}</dd>
          <dt>Second factor</dt>
          <dd>
            {session.mfaEnabled ? 'Enrolled' : 'Not enrolled'} ·{' '}
            <Link href="/admin/security">manage security</Link>
          </dd>
          <dt>Session expires</dt>
          <dd>{session.expiresAt.toISOString()}</dd>
        </dl>
      </section>

      <section>
        <h2>Content database</h2>
        {!status.configured ? (
          <p className="status-bad">Database not configured. Set DATABASE_URL.</p>
        ) : 'error' in status ? (
          <>
            <p className="status-bad">Database unreachable</p>
            <p className="muted">{status.error}</p>
          </>
        ) : (
          <>
            <p>
              <span className={status.migrations.schemaReady ? 'status-ok' : 'status-bad'}>
                {status.migrations.applied} migrations applied
              </span>
            </p>
            <table className="data-table">
              <caption
                className="small muted"
                style={{ textAlign: 'left', padding: '0 0 var(--space-xs)' }}
              >
                Row counts, including drafts, private and archived records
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
          </>
        )}
      </section>

      <section>
        <h2>Recent activity</h2>
        <p className="muted">
          {auditCount} audited {auditCount === 1 ? 'entry' : 'entries'} in total. Open the{' '}
          <Link href="/admin/audit">audit log</Link> for the full trail.
        </p>
        {auditEntries.length === 0 ? (
          <p className="muted">Nothing has been recorded yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">Actor</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {auditEntries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.action}</td>
                  <td>{entry.actorEmail ?? '—'}</td>
                  <td>{entry.createdAt.toISOString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
