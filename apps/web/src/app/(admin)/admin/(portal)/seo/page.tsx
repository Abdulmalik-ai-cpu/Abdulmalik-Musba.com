import { getDefaultPool, listRedirects } from '@portfolio/database';
import { RedirectsManager } from '@/components/admin/redirects-manager';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** SEO controls and the permanent link register (§26, §50, §51, §89). */
export default async function SeoPage() {
  const redirects = await listRedirects(getDefaultPool());

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Search and permanent links
        </p>
        <h1>Search, SEO and permanent links</h1>
        <p className="muted">
          Each record&apos;s search title, description and indexing instruction live on its own
          edit form. This page keeps the addresses that have moved.
        </p>
      </section>

      <RedirectsManager
        redirects={redirects.map((redirect) => ({
          id: redirect.id,
          fromPath: redirect.fromPath,
          toPath: redirect.toPath,
          statusCode: redirect.statusCode,
          note: redirect.note,
          isActive: redirect.isActive,
          createdAt: redirect.createdAt,
        }))}
      />
    </>
  );
}
