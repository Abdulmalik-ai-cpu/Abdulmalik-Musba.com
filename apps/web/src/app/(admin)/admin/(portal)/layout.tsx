import { getAdminPageSession } from '@/lib/security/page-session';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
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
        <nav className="admin-nav" aria-label="Super Admin sections">
          <Link href="/admin">Dashboard</Link>
          <Link href="/admin/security">Security</Link>
          <Link href="/admin/private-data">Private data</Link>
          <Link href="/admin/audit">Audit log</Link>
        </nav>
        <SignOutButton />
      </header>
      {children}
    </div>
  );
}
