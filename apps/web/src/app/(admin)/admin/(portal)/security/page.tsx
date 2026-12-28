import { getAdminPageSession } from '@/lib/security/page-session';
import { authServiceOptions } from '@/lib/security/config';
import { listSessions, signInActivity, SESSION_COOKIE_NAME } from '@portfolio/security';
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
  const options = authServiceOptions();
  const [sessions, activity] = await Promise.all([
    listSessions(options, { token }),
    signInActivity(options, { token, limit: 10 }),
  ]);
  const listed = sessions ?? [];
  const recentAttempts = activity?.attempts ?? [];
  const failuresLastDay = activity?.failuresLastDay ?? 0;

  return (
    <div className="admin-stack">
      <section>
        <h1>Security</h1>
        <p className="muted">
          Sessions are stored server-side and expire after {options.policy?.idleMinutes} minutes of
          inactivity or {options.policy?.absoluteMinutes} minutes in total.
        </p>
        <SecurityPanel
          mfaEnabled={session.mfaEnabled}
          sessions={listed.map((entry) => ({
            id: entry.id,
            createdAt: entry.createdAt.toISOString(),
            lastSeenAt: entry.lastSeenAt.toISOString(),
            expiresAt: entry.expiresAt.toISOString(),
            userAgent: entry.userAgent,
            current: entry.current,
          }))}
        />
      </section>

      <section>
        <h2>Sign-in activity</h2>
        <p className="muted">
          Every attempt is kept in the ledger as a hash of the email and of the address, never in
          clear. Five failures per email or per address within fifteen minutes are throttled, and
          ten consecutive failures lock the account for fifteen minutes.
        </p>
        {failuresLastDay >= 3 ? (
          <p className="notice notice--bad" role="status">
            {failuresLastDay} failed {failuresLastDay === 1 ? 'attempt' : 'attempts'} in the last 24
            hours. If those were not yours, change the password and revoke the sessions above.
          </p>
        ) : null}
        {recentAttempts.length > 0 ? (
          <table className="data-table">
            <caption className="muted">The ten most recent attempts, newest first.</caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Outcome</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {recentAttempts.map((attempt, index) => (
                <tr key={`${attempt.createdAt.toISOString()}-${index}`}>
                  <td>
                    <time dateTime={attempt.createdAt.toISOString()}>
                      {attempt.createdAt.toISOString()}
                    </time>
                  </td>
                  <td>{attempt.outcome}</td>
                  <td>{attempt.ipHash ? `${attempt.ipHash.slice(0, 12)}…` : 'not recorded'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No sign-in attempts recorded yet.</p>
        )}
      </section>
    </div>
  );
}
