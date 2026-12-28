import { getDefaultPool, listContent } from '@portfolio/database';
import { NavigationOrder } from '@/components/admin/navigation-order';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

const MENUS: { value: string; label: string; note: string }[] = [
  { value: 'PRIMARY', label: 'Primary navigation', note: 'The menu in the public header.' },
  { value: 'FOOTER_QUICK', label: 'Footer — quick links', note: 'Shortcuts in the footer.' },
  { value: 'FOOTER_LEGAL', label: 'Footer — legal', note: 'Privacy and terms links.' },
  { value: 'FOOTER_CONTACT', label: 'Footer — contact', note: 'Email and contact destinations.' },
  {
    value: 'FOOTER_SOCIAL',
    label: 'Footer — social profiles',
    note: 'External profiles such as ORCID or GitHub.',
  },
];

/** Navigation (§109): add, remove, reorder, relabel and hide items, per menu. */
export default async function NavigationPage() {
  const items = await listContent(getDefaultPool(), 'navigation_item', { pageSize: 100 });

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Navigation
        </p>
        <h1>Navigation</h1>
        <p className="muted">
          Destinations are validated: an internal item must begin with “/”, an external one must be
          an http(s) address. Hidden items stay stored but are not rendered.
        </p>
      </section>

      {MENUS.map((menu) => {
        const rows = items.rows
          .filter((row) => row.menu === menu.value)
          .map((row) => ({
            id: String(row.id),
            label: String(row.label ?? ''),
            destination: String(row.destination ?? ''),
            isVisible: Boolean(row.isVisible),
            isExternal: Boolean(row.isExternal),
          }));

        return (
          <section className="panel" key={menu.value}>
            <h2>{menu.label}</h2>
            <p className="small muted">{menu.note}</p>
            <NavigationOrder items={rows} />
            <p className="form-actions">
              <Link
                className="button button--quiet"
                href={`/admin/content/navigation_item/new?menu=${menu.value}`}
              >
                Add item
              </Link>
            </p>
          </section>
        );
      })}
    </>
  );
}
