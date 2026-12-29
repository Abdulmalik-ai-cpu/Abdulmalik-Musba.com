import { getAdminPageSession } from '@/lib/security/page-session';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { contentMenuGroups, entityUi } from '@/lib/admin/registry';
import { SignOutButton } from './sign-out-button';

export const dynamic = 'force-dynamic';

/**
 * The authenticated shell of the Super Admin Portal (§32, §33). Every page below this layout
 * depends on a validated server-side session; there is no client-side gate to bypass.
 */
export default async function AdminPortalLayout({ children }: { children: ReactNode }) {
  const session = await getAdminPageSession();
  if (!session) redirect('/admin/login');

  return (
    <div className="admin-layout">
      <header className="admin-header">
        <p className="small muted">
          Signed in as <strong>{session.principal.email}</strong> · {session.principal.role}
          {session.mfaEnabled ? ' · second factor active' : ' · second factor not enrolled'}
        </p>
        <nav className="admin-nav" aria-label="Super Admin shortcuts">
          <Link href="/admin">Dashboard</Link>
          <Link href="/admin/messages">Messages</Link>
          <Link href="/admin/media">Media</Link>
          <Link href="/admin/profile">Profile</Link>
          <Link href="/admin/analytics">Analytics</Link>
          <Link href="/admin/security">Security</Link>
          <Link href="/admin/health">System health</Link>
          <Link href="/admin/audit">Audit log</Link>
          <Link href="/" target="_blank" rel="noreferrer">
            View public site
          </Link>
        </nav>
        <SignOutButton />
      </header>

      <div className="portal">
        <aside className="portal-sidebar">
          <nav aria-label="Super Admin sections">
            <h2>Content</h2>
            <ul className="portal-menu">
              {contentMenuGroups.flatMap((group) =>
                group.entities.map((entity) => (
                  <li key={entity}>
                    <Link href={`/admin/content/${entity}`}>{entityUi[entity].plural}</Link>
                  </li>
                )),
              )}
            </ul>
          </nav>

          <nav aria-label="Media and identity">
            <h2>Library</h2>
            <ul className="portal-menu">
              <li>
                <Link href="/admin/media">Media library</Link>
              </li>
              <li>
                <Link href="/admin/content/document">Documents</Link>
              </li>
              <li>
                <Link href="/admin/content/navigation_item">Navigation</Link>
              </li>
              <li>
                <Link href="/admin/profile">Profile and biography</Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Appearance">
            <h2>Appearance</h2>
            <ul className="portal-menu">
              <li>
                <Link href="/admin/homepage">Homepage</Link>
              </li>
              <li>
                <Link href="/admin/footer">Footer</Link>
              </li>
              <li>
                <Link href="/admin/settings">Settings and theme</Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Messages">
            <h2>Messages</h2>
            <ul className="portal-menu">
              <li>
                <Link href="/admin/messages">Contact inbox</Link>
              </li>
              <li>
                <Link href="/admin/notifications">Notifications</Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Insights and integrations">
            <h2>Insights</h2>
            <ul className="portal-menu">
              <li>
                <Link href="/admin/analytics">Analytics</Link>
              </li>
              <li>
                <Link href="/admin/integrations">Integrations</Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="System">
            <h2>System</h2>
            <ul className="portal-menu">
              <li>
                <Link href="/admin/security">Security</Link>
              </li>
              <li>
                <Link href="/admin/health">System health</Link>
              </li>
              <li>
                <Link href="/admin/export">Content export</Link>
              </li>
              <li>
                <Link href="/admin/private-data">Private data</Link>
              </li>
              <li>
                <Link href="/admin/audit">Audit log</Link>
              </li>
            </ul>
          </nav>
        </aside>

        <main className="portal-main" id="main">
          {children}
        </main>
      </div>
    </div>
  );
}
