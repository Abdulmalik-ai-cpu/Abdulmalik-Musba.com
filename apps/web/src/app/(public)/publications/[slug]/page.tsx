import { formatPeriod } from '@portfolio/utilities';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/public/json-ld';
import { MetaList, PageHeader, Prose, Section, TagList } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { loadPublicationDetail, loadTaxonomyTerms } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { loadSeoContext, pageMetadata, siteOrigin } from '@/lib/public-seo';
import { publicationSchema } from '@/lib/structured-data';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadPublicationDetail(slug).catch(() => null);
  const publication = result?.status === 'ready' ? result.data : null;

  if (!publication) {
    return pageMetadata({
      title: publicCopy.sections.publications,
      path: '/publications',
      noIndex: true,
    });
  }

  return pageMetadata({
    title: publication.seoTitle ?? publication.title,
    description: publication.seoDescription ?? publication.abstract,
    path: `/publications/${publication.slug}`,
    modifiedTime: publication.updatedAt,
    robotsPolicy: publication.robotsPolicy,
  });
}

/** One publication (§26 publication metadata, §50 /publications/publication-name). */
export default async function PublicationDetailPage(props: { params: Params }) {
  await requireSection('PUBLICATIONS');
  const { slug } = await props.params;
  const result = await loadPublicationDetail(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const publication = result.data;
  const [terms, seo] = await Promise.all([
    loadTaxonomyTerms('publication', publication.id),
    loadSeoContext(),
  ]);
  const taxonomy = terms.status === 'ready' ? terms.data : [];
  const doiUrl = publication.doi ? `https://doi.org/${publication.doi}` : null;

  return (
    <article>
      <JsonLd
        data={publicationSchema({
          publication,
          origin: siteOrigin(),
          siteName: seo.siteName,
        })}
      />
      <PageHeader title={publication.title} intro={publication.abstract} />

      <MetaList
        items={[
          {
            term: publicCopy.labels.kind,
            value: valueLabels.publicationType[publication.publicationType],
          },
          { term: publicCopy.labels.venue, value: publication.venue },
          { term: publicCopy.labels.publisher, value: publication.publisher },
          { term: publicCopy.labels.period, value: formatPeriod(publication) || null },
          { term: publicCopy.labels.authors, value: publication.authors.join(', ') || null },
          {
            term: publicCopy.labels.doi,
            value: doiUrl ? (
              <a href={doiUrl} rel="noopener noreferrer" target="_blank">
                {publication.doi}
              </a>
            ) : null,
          },
          {
            term: publicCopy.labels.document,
            value: publication.externalUrl ? (
              <a href={publication.externalUrl} rel="noopener noreferrer" target="_blank">
                {publication.externalUrl}
              </a>
            ) : null,
          },
        ]}
      />

      {publication.keywords.length > 0 ? (
        <TagList tags={publication.keywords} label={publicCopy.labels.keywords} />
      ) : null}

      {taxonomy.length > 0 ? (
        <TagList tags={taxonomy.map((term) => term.name)} label={publicCopy.labels.tags} />
      ) : null}

      {publication.abstract ? (
        <Section id="publication-abstract" title={publicCopy.labels.abstract}>
          <Prose markdown={publication.abstract} />
        </Section>
      ) : null}

      {publication.citationText ? (
        <Section id="publication-citation" title={publicCopy.labels.citation}>
          <Prose markdown={publication.citationText} />
        </Section>
      ) : null}

      {publication.research.length > 0 ? (
        <Section id="publication-research" title={publicCopy.labels.relatedResearch}>
          <ul className="link-list">
            {publication.research.map((research) => (
              <li key={research.id}>
                <Link href={`/research/${research.slug}`}>{research.title}</Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {publication.projects.length > 0 ? (
        <Section id="publication-projects" title={publicCopy.labels.relatedProjects}>
          <ul className="link-list">
            {publication.projects.map((project) => (
              <li key={project.id}>
                <Link href={`/projects/${project.slug}`}>{project.title}</Link>
              </li>
            ))}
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
