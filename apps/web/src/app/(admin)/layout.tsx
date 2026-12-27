import { getServerEnv } from '@portfolio/config';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The admin area is a separate area of the modular monolith (§5, §73). Until the Super Admin
 * authentication model of Group B is installed, the area denies every request instead of
 * exposing an unauthenticated administrative surface (§36, §119).
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  if (!getServerEnv().ADMIN_AREA_ENABLED) {
    notFound();
  }

  return (
    <div className="page">
      <main id="main" className="page__inner admin-shell">
        {children}
      </main>
    </div>
  );
}
