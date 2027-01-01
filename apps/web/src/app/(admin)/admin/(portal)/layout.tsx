import { getAdminPageSession } from '@/lib/security/page-session';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { contentMenuGroups, entityUi } from '@/lib/admin/registry';
import { SignOutButton } from './sign-out-button';

export const dynamic = 'force-dynamic';

/**
 * The portal puts more than twenty links on screen. Each one Next.js prefetches renders a dynamic
 * page and validates the session, so the queue for links nobody clicked delayed the one they did.
 * Navigation still feels instant because the route group has a `loading.tsx` boundary.
 */
function PortalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false}>
      {children}
    </Link>
  );
}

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
          <PortalLink href="/admin">Dashboard</PortalLink>
          <PortalLink href="/admin/messages">Messages</PortalLink>
          <PortalLink href="/admin/media">Media</PortalLink>
          <PortalLink href="/admin/profile">Profile</PortalLink>
          <PortalLink href="/admin/analytics">Analytics</PortalLink>
          <PortalLink href="/admin/security">Security</PortalLink>
          <PortalLink href="/admin/health">System health</PortalLink>
          <PortalLink href="/admin/audit">Audit log</PortalLink>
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
                    <PortalLink href={`/admin/content/${entity}`}>
                      {entityUi[entity].plural}
                    </PortalLink>
                  </li>
                )),
              )}
            </ul>
          </nav>

          <nav aria-label="Media and identity">
            <h2>Library</h2>
            <ul className="portal-menu">
              <li>
                <PortalLink href="/admin/media">Media library</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/content/document">Documents</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/content/navigation_item">Navigation</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/profile">Profile and biography</PortalLink>
              </li>
            </ul>
          </nav>

          <nav aria-label="Appearance">
            <h2>Appearance</h2>
            <ul className="portal-menu">
              <li>
                <PortalLink href="/admin/homepage">Homepage</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/footer">Footer</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/settings">Settings and theme</PortalLink>
              </li>
            </ul>
          </nav>

          <nav aria-label="Messages">
            <h2>Messages</h2>
            <ul className="portal-menu">
              <li>
                <PortalLink href="/admin/messages">Contact inbox</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/notifications">Notifications</PortalLink>
              </li>
            </ul>
          </nav>

          <nav aria-label="Insights and integrations">
            <h2>Insights</h2>
            <ul className="portal-menu">
              <li>
                <PortalLink href="/admin/analytics">Analytics</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/integrations">Integrations</PortalLink>
              </li>
            </ul>
          </nav>

          <nav aria-label="System">
            <h2>System</h2>
            <ul className="portal-menu">
              <li>
                <PortalLink href="/admin/security">Security</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/health">System health</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/export">Content export</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/private-data">Private data</PortalLink>
              </li>
              <li>
                <PortalLink href="/admin/audit">Audit log</PortalLink>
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
