import {
  contentEntities,
  getContent,
  getDefaultPool,
  isContentEntity,
  listContent,
  type ContentEntityKey,
} from '@portfolio/database';
import { ContentError } from '@portfolio/database';
import { entityUi, formatFieldValue } from '@/lib/admin/registry';
import { EntityForm } from '@/components/admin/entity-form';
import { RecordActions } from '@/components/admin/record-actions';
import { RevisionsPanel } from '@/components/admin/revisions-panel';
import { StatusBadge } from '@/components/admin/status-badge';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Snapshot keys are column names; the history table shows the field names an owner recognises. */
function columnLabelsFor(entity: ContentEntityKey): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const [key, column] of Object.entries(contentEntities[entity].columns)) {
    labels[column] = key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  }
  return labels;
}

interface PageProps {
  params: Promise<{ entity: string; id: string }>;
}

export default async function ContentRecordPage({ params }: PageProps) {
  const { entity, id } = await params;
  if (!isContentEntity(entity)) notFound();

  const ui = entityUi[entity];
  let record: Record<string, unknown>;
  try {
    record = await getContent(getDefaultPool(), entity, id);
  } catch (error) {
    if (error instanceof ContentError && error.code === 'not_found') notFound();
    throw error;
  }

  const title = String(record[ui.titleField] ?? record.id ?? 'Record');
  const isPage = entity === 'page';
  const sections = isPage
    ? await listContent(getDefaultPool(), 'page_section', { parentId: id, pageSize: 100 })
    : null;

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> /{' '}
          <Link href={`/admin/content/${entity}`}>{ui.plural}</Link> / {title.slice(0, 60)}
        </p>
        <h1>{title}</h1>
        <p className="small muted">
          {ui.publishable && <StatusBadge state={String(record.publishState ?? 'DRAFT')} />}{' '}
          {record.deletedAt ? <span className="badge badge--archived">In the trash</span> : null} ·
          last changed {String(record.updatedAt ?? '')}
        </p>
      </section>

      <section className="panel">
        <h2>Details</h2>
        <EntityForm
          entity={entity}
          record={record}
          recordId={id}
          parentId={String(record.pageId ?? '') || null}
        />
      </section>

      {ui.publishable && (
        <RecordActions
          entity={entity}
          id={id}
          publishState={String(record.publishState ?? 'DRAFT')}
          publishable={ui.publishable}
        />
      )}

      {sections && (
        <section className="panel">
          <h2>Sections</h2>
          <p className="muted small">
            The order here is the order on the page. A hidden section is stored but not rendered.
          </p>
          {sections.rows.length === 0 ? (
            <p className="empty-state">This page has no sections yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Heading</th>
                    <th scope="col">Visible</th>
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
                      <td>
                        <Link href={`/admin/content/page_section/${section.id}`}>Edit</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="form-actions">
            <Link className="button" href={`/admin/content/page_section/new?pageId=${id}`}>
              Add section
            </Link>
          </p>
        </section>
      )}

      {entity === 'page_section' && record.pageId ? (
        <p className="small">
          Part of <Link href={`/admin/content/page/${record.pageId}`}>its page</Link>.
        </p>
      ) : null}

      <RevisionsPanel entity={entity} id={id} columnLabels={columnLabelsFor(entity)} />

      {!ui.publishable && (
        <p className="small muted">
          This register does not publish on its own; records that reference it decide visibility.
        </p>
      )}

      <p className="small muted">
        Shown fields: {ui.fields.map((field) => field.label).join(', ')} — values are read back from
        the database after every save.
      </p>
      <p className="small muted">
        Current title field value:{' '}
        {formatFieldValue(
          ui.fields.find((field) => field.name === ui.titleField) ?? {
            name: ui.titleField,
            label: 'Title',
            type: 'text',
          },
          record[ui.titleField],
        )}
      </p>
    </>
  );
}
