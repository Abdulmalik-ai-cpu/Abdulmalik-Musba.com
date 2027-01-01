import {
  checkDatabaseHealth,
  getDashboardFigures,
  getDefaultPool,
  publishDueContent,
  withTransaction,
} from '@portfolio/database';
import { entityUi } from '@/lib/admin/registry';
import { getStorage } from '@/lib/storage';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

/**
 * What is happening, what needs attention, what changed and whether the system is healthy
 * (§32, §66). Every number is counted from the database on this request; nothing is decorative.
 */
export default async function DashboardPage() {
  const db = getDefaultPool();
  const health = await checkDatabaseHealth(db);

  // Due scheduled records become published here as well as at read time (§85).
  const promoted = await withTransaction(db, (tx) => publishDueContent(tx));
  const figures = await getDashboardFigures(db);

  const { storage, bucket } = getStorage();
  let storageReachable = false;
  try {
    await storage.exists(bucket, 'health-probe');
    storageReachable = true;
  } catch {
    storageReachable = false;
  }

  const attention: { text: string; href: string }[] = [];
  if (!figures.totals.identityConfigured) {
    attention.push({
      text: 'The profile identity has not been created yet.',
      href: '/admin/profile',
    });
  }
  if (figures.totals.drafts > 0) {
    attention.push({
      text: `${figures.totals.drafts} draft${figures.totals.drafts === 1 ? '' : 's'} not published.`,
      href: '/admin/content/project?publishState=DRAFT',
    });
  }
  if (figures.scheduled.length > 0) {
    attention.push({
      text: `${figures.scheduled.length} record${figures.scheduled.length === 1 ? '' : 's'} waiting to publish.`,
      href: '#scheduled',
    });
  }
  if (figures.totals.pages === 0) {
    attention.push({ text: 'No page has been created yet.', href: '/admin/homepage' });
  }
  if (figures.totals.newContacts > 0) {
    attention.push({
      text: `${figures.totals.newContacts} new contact message${figures.totals.newContacts === 1 ? '' : 's'} waiting.`,
      href: '/admin/messages?status=NEW',
    });
  }
  if (figures.totals.unreadNotifications > 0) {
    attention.push({
      text: `${figures.totals.unreadNotifications} unread notification${figures.totals.unreadNotifications === 1 ? '' : 's'}.`,
      href: '/admin/notifications',
    });
  }

  return (
    <>
      <section aria-labelledby="dashboard-heading">
        <h1 id="dashboard-heading">Dashboard</h1>
        <p className="muted">
          Read from the database on every load. Publication times are evaluated on the server.
        </p>
      </section>

      <section className="panel" aria-label="Totals">
        <div className="panel-grid">
          <div className="metric">
            <span className="small muted">Published</span>
            <strong>{figures.totals.published}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Drafts</span>
            <strong>{figures.totals.drafts}</strong>
          </div>
          <div className="metric">
            <span className="small muted">In review</span>
            <strong>{figures.totals.inReview}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Scheduled</span>
            <strong>{figures.totals.scheduled}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Archived</span>
            <strong>{figures.totals.archived}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Media assets</span>
            <strong>{figures.totals.media}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Documents</span>
            <strong>{figures.totals.documents}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Pages</span>
            <strong>{figures.totals.pages}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Contact messages</span>
            <strong>{figures.totals.contacts}</strong>
          </div>
          <div className="metric">
            <span className="small muted">Unread notifications</span>
            <strong>{figures.totals.unreadNotifications}</strong>
          </div>
        </div>
        {promoted.length > 0 && (
          <p className="notice notice--ok" role="status">
            Published {promoted.length} scheduled record{promoted.length === 1 ? '' : 's'} just now.
          </p>
        )}
      </section>

      <section className="panel" aria-labelledby="attention-heading">
        <h2 id="attention-heading">Needs attention</h2>
        {attention.length === 0 ? (
          <p className="muted">Nothing is waiting on you.</p>
        ) : (
          <ul>
            {attention.map((item) => (
              <li key={item.text}>
                <Link href={item.href}>{item.text}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="scheduled-heading" id="scheduled">
        <h2 id="scheduled-heading">Scheduled publication</h2>
        {figures.scheduled.length === 0 ? (
          <p className="muted">Nothing is scheduled.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col">Type</th>
                  <th scope="col">Publishes</th>
                </tr>
              </thead>
              <tbody>
                {figures.scheduled.map((row) => (
                  <tr key={`${row.entity}-${row.id}`}>
                    <td>
                      <Link href={`/admin/content/${row.entity}/${row.id}`}>{row.title}</Link>
                    </td>
                    <td>{entityUi[row.entity as keyof typeof entityUi]?.label ?? row.entity}</td>
                    <td>{new Date(row.scheduledFor).toLocaleString('en-GB')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="distribution-heading">
        <h2 id="distribution-heading">Content distribution</h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Published</th>
                <th scope="col">Draft</th>
                <th scope="col">In review</th>
                <th scope="col">Scheduled</th>
                <th scope="col">Archived</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(figures.counts).map(([entity, states]) => (
                <tr key={entity}>
                  <td>
                    <Link href={`/admin/content/${entity}`}>
                      {entityUi[entity as keyof typeof entityUi]?.plural ?? entity}
                    </Link>
                  </td>
                  <td>{states.PUBLISHED ?? 0}</td>
                  <td>{states.DRAFT ?? 0}</td>
                  <td>{states.IN_REVIEW ?? 0}</td>
                  <td>{states.SCHEDULED ?? 0}</td>
                  <td>{states.ARCHIVED ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-labelledby="activity-heading">
        <h2 id="activity-heading">Recent activity</h2>
        {figures.recentActivity.length === 0 ? (
          <p className="muted">No administrative action has been recorded yet.</p>
        ) : (
          <ul className="revision-list">
            {figures.recentActivity.map((entry) => (
              <li key={entry.id}>
                <span>
                  <strong>{entry.action}</strong> {entry.entityType ?? ''}
                </span>
                <span className="small muted">
                  {new Date(entry.createdAt).toLocaleString('en-GB')}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="small">
          <Link href="/admin/audit">Open the full audit log</Link>
        </p>
      </section>

      <section className="panel" aria-labelledby="health-heading">
        <h2 id="health-heading">System status</h2>
        <dl className="definition-list">
          <dt>Database</dt>
          <dd className={health.connected ? 'status-ok' : 'status-bad'}>
            {health.connected ? 'Connected' : 'Unreachable'}
          </dd>
          <dt>Schema</dt>
          <dd className={health.schemaReady ? 'status-ok' : 'status-bad'}>
            {health.schemaReady
              ? `${health.appliedMigrations} migrations applied`
              : health.ledgerPresent
                ? `${health.pendingMigrations ?? 'Some'} migrations pending — run npm run db:migrate`
                : 'No migration ledger — run npm run db:migrate'}
          </dd>
          <dt>Media storage</dt>
          <dd className={storageReachable ? 'status-ok' : 'status-bad'}>
            {storageReachable ? `Writable (${bucket})` : 'Unavailable'}
          </dd>
        </dl>
      </section>

      <section className="panel" aria-labelledby="sections-heading">
        <h2 id="sections-heading">Public sections</h2>
        <p className="muted small">
          Switch a section off and it disappears from the public site, not only from the menu
          (§107).
        </p>
        <ul className="revision-list">
          {figures.sections.map((section) => (
            <li key={section.section}>
              <span>{section.section}</span>
              <span
                className={`badge ${section.isEnabled ? 'badge--published' : 'badge--archived'}`}
              >
                {section.isEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </li>
          ))}
        </ul>
        <p className="small">
          <Link href="/admin/homepage">Manage sections and the homepage</Link>
        </p>
      </section>
    </>
  );
}
