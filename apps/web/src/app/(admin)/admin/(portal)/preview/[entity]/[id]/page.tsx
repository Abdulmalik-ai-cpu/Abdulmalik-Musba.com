import {
  ContentError,
  getContent,
  getDefaultPool,
  isContentEntity,
  listContent,
} from '@portfolio/database';
import { entityUi, formatFieldValue } from '@/lib/admin/registry';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Preview',
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ entity: string; id: string }>;
}

/**
 * Draft preview (§84). It sits behind the admin session, is never linked from the public site,
 * is excluded from indexing, and renders the stored draft rather than a copy of it.
 */
export default async function PreviewPage({ params }: PageProps) {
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

  const fields = ui.fields.filter((field) => {
    const value = record[field.name];
    return (
      value !== null &&
      value !== undefined &&
      value !== '' &&
      !(Array.isArray(value) && value.length === 0)
    );
  });

  const isArticle = entity === 'article';
  const isPage = entity === 'page';
  const sections = isPage
    ? await listContent(getDefaultPool(), 'page_section', { parentId: id, pageSize: 100 })
    : null;

  return (
    <>
      <p className="notice preview-banner" role="status">
        Preview of stored draft content. This page requires an admin session and is not public.
      </p>

      <article className="preview-shell">
        <header>
          <p className="small muted">{ui.label}</p>
          <h1>{String(record[ui.titleField] ?? 'Untitled')}</h1>
          {typeof record.summary === 'string' && record.summary ? (
            <p className="muted">{record.summary}</p>
          ) : null}
          {typeof record.excerpt === 'string' && record.excerpt ? (
            <p className="muted">{record.excerpt}</p>
          ) : null}
        </header>

        {isPage && (
          <>
            {typeof record.heroHeading === 'string' && record.heroHeading ? (
              <h2>{record.heroHeading}</h2>
            ) : null}
            {typeof record.heroSubheading === 'string' && record.heroSubheading ? (
              <p>{record.heroSubheading}</p>
            ) : null}
            {sections?.rows.map((section) => (
              <section key={String(section.id)}>
                <h2>{String(section.heading ?? section.kind ?? 'Section')}</h2>
                {typeof section.bodyMd === 'string' && section.bodyMd ? (
                  <p>{section.bodyMd}</p>
                ) : null}
              </section>
            ))}
          </>
        )}

        {isArticle && typeof record.contentMd === 'string' ? (
          <div>
            {record.contentMd.split(/\n{2,}/).map((paragraph) => (
              <p key={paragraph.slice(0, 40)}>{paragraph}</p>
            ))}
          </div>
        ) : null}

        {!isPage && !isArticle && (
          <dl className="definition-list">
            {fields.map((field) => (
              <div key={field.name} style={{ display: 'contents' }}>
                <dt>{field.label}</dt>
                <dd>{formatFieldValue(field, record[field.name])}</dd>
              </div>
            ))}
          </dl>
        )}
      </article>

      <p className="form-actions">
        <Link className="button button--quiet" href={`/admin/content/${entity}/${id}`}>
          Back to the editor
        </Link>
      </p>
    </>
  );
}
