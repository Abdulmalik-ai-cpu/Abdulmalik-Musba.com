import { getDefaultPool, listAuditEntries } from '@portfolio/database';
import { getAdminPageSession } from '@/lib/security/page-session';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Audit log',
  robots: { index: false, follow: false },
};

/** The administrative audit trail (§38). Metadata is redacted before it is stored (§120). */
export default async function AdminAuditPage() {
  const session = await getAdminPageSession();
  if (!session) redirect('/admin/login');

  const entries = await listAuditEntries(getDefaultPool(), { limit: 100 });

  return (
    <div className="admin-stack">
      <h1>Audit log</h1>
      <p className="muted">The most recent 100 recorded actions, newest first.</p>

      {entries.length === 0 ? (
        <p className="muted">Nothing has been recorded yet.</p>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Action</th>
              <th scope="col">Actor</th>
              <th scope="col">Entity</th>
              <th scope="col">Metadata</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td className="small">{entry.createdAt.toISOString()}</td>
                <td>{entry.action}</td>
                <td className="small">{entry.actorEmail ?? '—'}</td>
                <td className="small">
                  {entry.entityType ?? '—'}
                  {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ''}
                </td>
                <td className="small">
                  {entry.metadata ? <code>{JSON.stringify(entry.metadata)}</code> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
