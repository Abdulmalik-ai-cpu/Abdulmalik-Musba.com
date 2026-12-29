import { getDefaultPool, listNotifications } from '@portfolio/database';
import { NotificationReadButton } from '@/components/admin/notification-read-button';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Notifications',
  robots: { index: false, follow: false },
};

/** In-app notifications (§44). They are durable rows, not a transient toast. */
export default async function NotificationsPage() {
  const notifications = await listNotifications(getDefaultPool(), 100);

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Notifications
        </p>
        <h1>Notifications</h1>
        <p className="muted">Operational events recorded by the platform. Nothing here is invented.</p>
      </section>

      {notifications.length === 0 ? (
        <p className="empty-state">No notifications yet.</p>
      ) : (
        <ul className="revision-list">
          {notifications.map((notification) => (
            <li key={notification.id}>
              <div>
                <strong>{notification.title}</strong>
                <p className="small muted">{notification.body}</p>
                <p className="small muted">
                  {new Date(notification.createdAt).toLocaleString('en-GB')}
                  {notification.entityType === 'contact_message' && notification.entityId ? (
                    <>
                      {' · '}
                      <Link href={`/admin/messages/${notification.entityId}`}>Open message</Link>
                    </>
                  ) : null}
                </p>
              </div>
              {notification.isRead ? (
                <span className="small muted">Read</span>
              ) : (
                <NotificationReadButton id={notification.id} />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
