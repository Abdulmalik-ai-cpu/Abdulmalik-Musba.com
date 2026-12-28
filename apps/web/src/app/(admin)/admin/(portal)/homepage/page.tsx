import { getDefaultPool, getSectionSettings, listContent } from '@portfolio/database';
import { SectionSwitches } from '@/components/admin/section-switches';
import { StatusBadge } from '@/components/admin/status-badge';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

const STANDARD_SECTIONS = [
  { kind: 'HERO', label: 'Hero' },
  { kind: 'INTRODUCTION', label: 'Introduction' },
  { kind: 'FEATURED_PROJECTS', label: 'Featured projects' },
  { kind: 'FEATURED_RESEARCH', label: 'Featured research' },
  { kind: 'SELECTED_PUBLICATIONS', label: 'Selected publications' },
  { kind: 'EXPERIENCE', label: 'Experience' },
  { kind: 'EDUCATION', label: 'Education' },
  { kind: 'SKILLS', label: 'Skills' },
  { kind: 'ACHIEVEMENTS', label: 'Achievements' },
  { kind: 'ARTICLES', label: 'Articles' },
  { kind: 'CONTACT_CTA', label: 'Contact invitation' },
];

/** The homepage is content, not code (§108): sections, their order, and what they show. */
export default async function HomepagePage() {
  const db = getDefaultPool();
  const pages = await listContent(db, 'page', { pageSize: 100 });
  const home = pages.rows.find((row) => row.kind === 'HOME');
  const sections = home
    ? await listContent(db, 'page_section', { parentId: String(home.id), pageSize: 100 })
    : null;
  const switches = await getSectionSettings(db);

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Homepage
        </p>
        <h1>Homepage</h1>
        <p className="muted">
          Section order and visibility are stored here and read by the public homepage. The design
          system keeps the layout intact; you choose what appears and in which order (§21, §108).
        </p>
      </section>

      {!home ? (
        <section className="panel">
          <h2>No homepage yet</h2>
          <p>
            Create a page of kind “Home”. Its hero text, sections and call to action are then
            editable here.
          </p>
          <p className="form-actions">
            <Link className="button" href="/admin/content/page/new?kind=HOME">
              Create the homepage
            </Link>
          </p>
        </section>
      ) : (
        <>
          <section className="panel">
            <h2>Hero</h2>
            <p>
              <StatusBadge state={String(home.publishState ?? 'DRAFT')} />{' '}
              <Link href={`/admin/content/page/${home.id}`}>
                {String(home.title ?? 'Homepage')}
              </Link>
            </p>
            <dl className="definition-list">
              <dt>Heading</dt>
              <dd>{String(home.heroHeading ?? '—')}</dd>
              <dt>Subheading</dt>
              <dd>{String(home.heroSubheading ?? '—')}</dd>
              <dt>Call to action</dt>
              <dd>
                {home.heroCtaLabel
                  ? `${home.heroCtaLabel} → ${home.heroCtaDestination ?? ''}`
                  : '—'}
              </dd>
            </dl>
            <p className="form-actions">
              <Link className="button button--quiet" href={`/admin/content/page/${home.id}`}>
                Edit the hero
              </Link>
              <Link className="button button--quiet" href={`/admin/preview/page/${home.id}`}>
                Preview
              </Link>
            </p>
          </section>

          <section className="panel">
            <h2>Sections</h2>
            {sections && sections.rows.length > 0 ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Kind</th>
                      <th scope="col">Heading</th>
                      <th scope="col">Visible</th>
                      <th scope="col">Items</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sections.rows.map((section) => (
                      <tr key={String(section.id)}>
                        <td>{String(section.displayOrder ?? 0)}</td>
                        <td>{String(section.kind ?? '')}</td>
                        <td>{String(section.heading ?? '—')}</td>
                        <td>{section.isVisible ? 'Yes' : 'No'}</td>
                        <td>{section.limitCount === null ? '—' : String(section.limitCount)}</td>
                        <td>
                          <Link href={`/admin/content/page_section/${section.id}`}>Edit</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty-state">No section yet. Add one of the standard sections below.</p>
            )}

            <h3>Add a standard section</h3>
            <p className="small muted">
              Add a section, then set its order and whether it is visible. Empty sections render
              nothing.
            </p>
            <p className="row-actions">
              {STANDARD_SECTIONS.map((section) => (
                <Link
                  className="button button--quiet"
                  key={section.kind}
                  href={`/admin/content/page_section/new?pageId=${home.id}&kind=${section.kind}`}
                >
                  Add {section.label}
                </Link>
              ))}
            </p>
          </section>
        </>
      )}

      <section className="panel">
        <h2>Optional sections</h2>
        <p className="muted small">
          Switching a section off removes it from the public site and from any list that would show
          it, so nothing links to an empty page (§107).
        </p>
        <SectionSwitches sections={switches} />
      </section>
    </>
  );
}
