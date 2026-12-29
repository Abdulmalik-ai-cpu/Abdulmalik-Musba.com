import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MetaList, PageHeader, Prose, Section, TagList } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { StructuredData } from '@/components/public/structured-data';
import { TermChips } from '@/components/public/term-chips';
import { publicMediaUrl } from '@/lib/media';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { loadPublicationDetail } from '@/lib/public-content';
import { loadTermsFor } from '@/lib/public-discovery';
import { requireSection } from '@/lib/public-guard';
import { absoluteUrl, pageMetadata } from '@/lib/seo';
import { breadcrumbSchema, scholarlyArticleSchema } from '@/lib/structured-data';
import { formatDate } from '@portfolio/utilities';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadPublicationDetail(slug).catch(() => null);
  const publication = result?.status === 'ready' ? result.data : null;

  if (!publication) return { title: publicCopy.sections.publications };

  return pageMetadata({
    path: `/publications/${publication.slug}`,
    title: publication.title,
    description: publication.abstract,
    type: 'article',
    publishedTime: publication.startDate ?? undefined,
    modifiedTime: publication.updatedAt,
  });
}

export default async function PublicationDetailPage(props: { params: Params }) {
  await requireSection('PUBLICATIONS');
  const { slug } = await props.params;
  const result = await loadPublicationDetail(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const publication = result.data;
  const terms = await loadTermsFor('PUBLICATION', publication.id);
  const doiUrl = publication.doi ? `https://doi.org/${publication.doi}` : null;

  return (
    <article>
      <StructuredData
        data={[
          scholarlyArticleSchema({
            title: publication.title,
            url: absoluteUrl(`/publications/${publication.slug}`),
            description: publication.abstract,
            datePublished: publication.startDate,
            venue: publication.venue,
            publisher: publication.publisher,
            doi: publication.doi,
            authors: publication.authors,
          }),
          breadcrumbSchema([
            { name: publicCopy.labels.home, url: absoluteUrl('/') },
            { name: publicCopy.sections.publications, url: absoluteUrl('/publications') },
            {
              name: publication.title,
              url: absoluteUrl(`/publications/${publication.slug}`),
            },
          ]),
        ]}
      />

      <PageHeader title={publication.title} />

      <MetaList
        items={[
          {
            term: publicCopy.labels.authors,
            value: publication.authors.length > 0 ? publication.authors.join(', ') : null,
          },
          {
            term: publicCopy.labels.kind,
            value: valueLabels.publicationType[publication.publicationType],
          },
          { term: publicCopy.labels.venue, value: publication.venue },
          { term: publicCopy.labels.publisher, value: publication.publisher },
          {
            term: publicCopy.labels.published,
            value: publication.startDate ? formatDate(publication.startDate) : null,
          },
          {
            term: publicCopy.labels.doi,
            value: doiUrl ? (
              <a href={doiUrl} rel="noopener noreferrer" target="_blank">
                {publication.doi}
              </a>
            ) : null,
          },
        ]}
      />

      {publication.keywords.length > 0 ? (
        <TagList tags={publication.keywords} label={publicCopy.labels.keywords} />
      ) : null}

      {terms.length > 0 ? <TermChips terms={terms} label={publicCopy.labels.topics} /> : null}

      <Prose markdown={publication.abstract} />

      {publication.citationText ? (
        <Section id="citation" title={publicCopy.labels.citation}>
          <Prose markdown={publication.citationText} />
        </Section>
      ) : null}

      {publication.externalUrl || publication.documentId ? (
        <Section id="publication-links" title={publicCopy.labels.publicationLinks}>
          <ul className="link-list">
            {publication.externalUrl ? (
              <li>
                <a href={publication.externalUrl} rel="noopener noreferrer" target="_blank">
                  {publicCopy.labels.externalLink}
                </a>
              </li>
            ) : null}
            {publication.documentId ? (
              <li>
                <a href={publicMediaUrl(publication.documentId)}>{publicCopy.labels.document}</a>
              </li>
            ) : null}
          </ul>
        </Section>
      ) : null}

      <p className="section__cta">
        <Link className="button button--quiet" href="/publications">
          {publicCopy.labels.backTo(publicCopy.sections.publications)}
        </Link>
      </p>
    </article>
  );
}
