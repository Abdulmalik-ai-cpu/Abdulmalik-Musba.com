import { getDefaultPool, isContentEntity, listContent } from '@portfolio/database';
import { contentListQuerySchema } from '@portfolio/validation';
import { entityUi, formatFieldValue } from '@/lib/admin/registry';
import { StatusBadge } from '@/components/admin/status-badge';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

interface PageProps {
  params: Promise<{ entity: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The list every entity shares: search, filter, sort, paginate, then edit (§76). */
export default async function ContentListPage({ params, searchParams }: PageProps) {
  const { entity } = await params;
  if (!isContentEntity(entity)) notFound();

  const ui = entityUi[entity];
  const query = await searchParams;
  const raw = Object.fromEntries(
    Object.entries(query).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = contentListQuerySchema.safeParse(raw);
  const deleted = raw.deleted === 'true';

  const result = await listContent(getDefaultPool(), entity, {
    ...(parsed.success ? parsed.data : {}),
    includeDeleted: deleted,
    pageSize: 30,
  });

  const pageCount = Math.max(Math.ceil(result.total / result.pageSize), 1);
  const fields = ui.listFields
    .map((name) => ui.fields.find((field) => field.name === name))
    .filter(Boolean);
  const base = `/admin/content/${entity}`;

  const pager = (page: number) => {
    const next = new URLSearchParams();
    if (raw.search) next.set('search', raw.search);
    if (raw.publishState) next.set('publishState', raw.publishState);
    if (deleted) next.set('deleted', 'true');
    next.set('page', String(page));
    return `${base}?${next.toString()}`;
  };

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / {ui.plural}
        </p>
        <h1>{ui.plural}</h1>
        <p className="muted">{ui.description}</p>
      </section>

      <form className="toolbar" action={base} method="get" role="search">
        <label className="field">
          Search
          <input type="search" name="search" defaultValue={raw.search ?? ''} maxLength={200} />
        </label>
        {ui.publishable && (
          <label className="field">
            State
            <select name="publishState" defaultValue={raw.publishState ?? ''}>
              <option value="">All</option>
              {['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'].map(
                (state) => (
                  <option key={state} value={state}>
                    {state.replace('_', ' ').toLowerCase()}
                  </option>
                ),
              )}
            </select>
          </label>
        )}
        <button className="button button--quiet" type="submit">
          Apply
        </button>
        <Link className="button" href={`${base}/new${ui.parentEntity ? '' : ''}`}>
          New {ui.label.toLowerCase()}
        </Link>
        <Link className="link-button" href={deleted ? base : `${base}?deleted=true`}>
          {deleted ? 'Show active records' : 'Show trash'}
        </Link>
      </form>

      {result.rows.length === 0 ? (
        <p className="empty-state">
          {deleted
            ? 'The trash is empty.'
            : `No ${ui.plural.toLowerCase()} yet. Create the first one with “New ${ui.label.toLowerCase()}”.`}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">
                  {ui.fields.find((field) => field.name === ui.titleField)?.label ?? 'Title'}
                </th>
                {fields
                  .filter(
                    (field) =>
                      field && field.name !== ui.titleField && field.name !== 'publishState',
                  )
                  .map((field) => (
                    <th scope="col" key={field?.name}>
                      {field?.label}
                    </th>
                  ))}
                {ui.publishable && <th scope="col">State</th>}
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={String(row.id)}>
                  <td>
                    <Link href={`${base}/${row.id}`}>
                      {String(row[ui.titleField] ?? row.id).slice(0, 80)}
                    </Link>
                  </td>
                  {fields
                    .filter(
                      (field) =>
                        field && field.name !== ui.titleField && field.name !== 'publishState',
                    )
                    .map((field) => (
                      <td key={field?.name}>
                        {field ? formatFieldValue(field, row[field.name]) : '—'}
                      </td>
                    ))}
                  {ui.publishable && (
                    <td>
                      <StatusBadge state={String(row.publishState ?? 'DRAFT')} />
                    </td>
                  )}
                  <td>
                    <Link href={`${base}/${row.id}`}>Edit</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="pagination">
        <span className="small muted">
          {result.total} record{result.total === 1 ? '' : 's'} · page {result.page} of {pageCount}
        </span>
        {result.page > 1 && <Link href={pager(result.page - 1)}>Previous</Link>}
        {result.page < pageCount && <Link href={pager(result.page + 1)}>Next</Link>}
      </div>
    </>
  );
}
