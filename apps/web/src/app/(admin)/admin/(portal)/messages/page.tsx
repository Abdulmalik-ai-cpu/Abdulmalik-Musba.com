import { getDefaultPool, listContactMessages } from '@portfolio/database';
import { contactListQuerySchema } from '@portfolio/validation';
import type { ContactStatus } from '@portfolio/domain';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Contact inbox',
  robots: { index: false, follow: false },
};

const STATUS_LABELS: Record<ContactStatus, string> = {
  NEW: 'New',
  READ: 'Read',
  IN_PROGRESS: 'In progress',
  RESPONDED: 'Responded',
  ARCHIVED: 'Archived',
  SPAM: 'Spam',
};

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The private contact inbox (§43). Every row is a real submission; nothing is seeded. */
export default async function MessagesPage({ searchParams }: PageProps) {
  const raw = await searchParams;
  const values = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = contactListQuerySchema.safeParse(values);
  const query = parsed.success ? parsed.data : { page: 1 };
  const result = await listContactMessages(getDefaultPool(), { ...query, pageSize: 25 });

  const pageCount = Math.max(Math.ceil(result.total / result.pageSize), 1);
  const base = '/admin/messages';
  const href = (status?: ContactStatus, page = 1) => {
    const next = new URLSearchParams();
    if (status) next.set('status', status);
    if (page > 1) next.set('page', String(page));
    const suffix = next.toString();
    return suffix ? `${base}?${suffix}` : base;
  };

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Messages
        </p>
        <h1>Contact inbox</h1>
        <p className="muted">
          Messages submitted through the public contact form. They are private; only this portal
          can read them.
        </p>
      </section>

      <nav className="toolbar" aria-label="Filter messages">
        <Link className={!query.status ? 'button' : 'link-button'} href={href()}>
          All ({result.counts.NEW + result.counts.READ + result.counts.IN_PROGRESS + result.counts.RESPONDED + result.counts.ARCHIVED + result.counts.SPAM})
        </Link>
        {(['NEW', 'READ', 'IN_PROGRESS', 'RESPONDED', 'ARCHIVED', 'SPAM'] as ContactStatus[]).map(
          (status) => (
            <Link
              key={status}
              className={query.status === status ? 'button' : 'link-button'}
              href={href(status)}
            >
              {STATUS_LABELS[status]} ({result.counts[status]})
            </Link>
          ),
        )}
      </nav>

      {result.rows.length === 0 ? (
        <p className="empty-state">No messages in this view.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Received</th>
                <th scope="col">From</th>
                <th scope="col">Subject</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((message) => (
                <tr key={message.id}>
                  <td className="small">{new Date(message.createdAt).toLocaleString('en-GB')}</td>
                  <td>
                    <strong>{message.name}</strong>
                    <br />
                    <span className="small muted">{message.email}</span>
                  </td>
                  <td>{message.subject}</td>
                  <td>
                    <span className={`status-badge status-badge--${message.status.toLowerCase()}`}>
                      {STATUS_LABELS[message.status]}
                    </span>
                  </td>
                  <td>
                    <Link href={`${base}/${message.id}`}>Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 ? (
        <nav className="pagination" aria-label="Message pages">
          {query.page > 1 ? <Link href={href(query.status, query.page - 1)}>Previous</Link> : null}
          <span className="small muted">
            Page {query.page} of {pageCount}
          </span>
          {query.page < pageCount ? (
            <Link href={href(query.status, query.page + 1)}>Next</Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
