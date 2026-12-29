import { getContactMessage, getDefaultPool } from '@portfolio/database';
import { ContactStatusForm } from '@/components/admin/contact-status-form';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Contact message',
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function MessagePage({ params }: PageProps) {
  const { id } = await params;
  const message = await getContactMessage(getDefaultPool(), id);
  if (!message) notFound();

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / <Link href="/admin/messages">Messages</Link> /{' '}
          {message.subject}
        </p>
        <h1>{message.subject}</h1>
        <p className="muted">
          Received {new Date(message.createdAt).toLocaleString('en-GB')} from{' '}
          <a href={`mailto:${message.email}`}>{message.name}</a>.
        </p>
      </section>

      <section className="panel">
        <dl className="definition-list">
          <dt>Name</dt>
          <dd>{message.name}</dd>
          <dt>Email</dt>
          <dd>
            <a href={`mailto:${message.email}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`}>
              {message.email}
            </a>
          </dd>
          <dt>Status</dt>
          <dd>{message.status.replace('_', ' ').toLowerCase()}</dd>
          <dt>Source</dt>
          <dd>{message.sourcePath ?? '—'}</dd>
          <dt>Notified</dt>
          <dd>{message.notificationSentAt ? new Date(message.notificationSentAt).toLocaleString('en-GB') : 'Not yet'}</dd>
        </dl>
      </section>

      <section className="panel" aria-labelledby="message-heading">
        <h2 id="message-heading">Message</h2>
        <p className="message-body">{message.message}</p>
      </section>

      <section className="panel" aria-labelledby="status-heading">
        <h2 id="status-heading">Response and archive</h2>
        <p className="muted small">
          Mark the message as responded when you have replied by email, or archive it when no
          action is needed. Status changes are audited.
        </p>
        <ContactStatusForm id={message.id} status={message.status} />
        <p className="small muted">
          Reply by email: <a href={`mailto:${message.email}`}>{message.email}</a>
        </p>
      </section>
    </>
  );
}
