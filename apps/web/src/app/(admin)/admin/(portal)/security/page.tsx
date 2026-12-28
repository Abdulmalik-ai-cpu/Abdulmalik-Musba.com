import { getAdminPageSession } from '@/lib/security/page-session';
import { authServiceOptions } from '@/lib/security/config';
import { listSessions, SESSION_COOKIE_NAME } from '@portfolio/security';
import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SecurityPanel } from './security-panel';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Security',
  robots: { index: false, follow: false },
};

/** Security settings of the single administrator (§34, §113). */
export default async function AdminSecurityPage() {
  const session = await getAdminPageSession();
  if (!session) redirect('/admin/login');

  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value ?? '';
  const sessions = (await listSessions(authServiceOptions(), { token })) ?? [];

  return (
    <div className="admin-stack">
      <h1>Security</h1>
      <p className="muted">
        Sessions are stored server-side and expire after {authServiceOptions().policy?.idleMinutes}{' '}
        minutes of inactivity or {authServiceOptions().policy?.absoluteMinutes} minutes in total.
      </p>
      <SecurityPanel
        mfaEnabled={session.mfaEnabled}
        sessions={sessions.map((entry) => ({
          id: entry.id,
          createdAt: entry.createdAt.toISOString(),
          lastSeenAt: entry.lastSeenAt.toISOString(),
          expiresAt: entry.expiresAt.toISOString(),
          userAgent: entry.userAgent,
          current: entry.current,
        }))}
      />
    </div>
  );
}
