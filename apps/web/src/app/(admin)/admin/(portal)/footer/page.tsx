import { getDefaultPool, getSiteSetting, listContent } from '@portfolio/database';
import { NavigationOrder } from '@/components/admin/navigation-order';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

const FOOTER_MENUS = [
  { value: 'FOOTER_QUICK', label: 'Quick links' },
  { value: 'FOOTER_LEGAL', label: 'Legal links' },
  { value: 'FOOTER_CONTACT', label: 'Contact links' },
  { value: 'FOOTER_SOCIAL', label: 'Social and external profiles' },
];

/** Footer control (§110): copyright text, quick, legal, contact and profile links. */
export default async function FooterPage() {
  const db = getDefaultPool();
  const [settings, items] = await Promise.all([
    getSiteSetting(db),
    listContent(db, 'navigation_item', { pageSize: 100 }),
  ]);

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Footer
        </p>
        <h1>Footer</h1>
        <p className="muted">
          Everything the public footer shows is configured here. The footer is rendered from these
          rows, not from hardcoded markup.
        </p>
      </section>

      <section className="panel">
        <h2>Text</h2>
        <dl className="definition-list">
          <dt>Copyright</dt>
          <dd>{settings.copyrightText ?? '—'}</dd>
          <dt>Note</dt>
          <dd>{settings.footerNote ?? '—'}</dd>
          <dt>Contact email</dt>
          <dd>{settings.contactEmail ?? '—'}</dd>
        </dl>
        <p className="form-actions">
          <Link className="button button--quiet" href="/admin/settings">
            Edit footer text in settings
          </Link>
        </p>
      </section>

      {FOOTER_MENUS.map((menu) => {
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
            <NavigationOrder items={rows} />
            <p className="form-actions">
              <Link
                className="button button--quiet"
                href={`/admin/content/navigation_item/new?menu=${menu.value}`}
              >
                Add link
              </Link>
            </p>
          </section>
        );
      })}
    </>
  );
}
