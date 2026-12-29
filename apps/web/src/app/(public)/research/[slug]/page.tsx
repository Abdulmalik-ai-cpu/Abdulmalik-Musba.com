import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MetaList, PageHeader, Prose, Section, TagList } from '@/components/public/primitives';
import { JsonLd } from '@/components/public/json-ld';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadResearchDetail, loadTaxonomyTerms } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { loadSeoContext, pageMetadata, siteOrigin } from '@/lib/public-seo';
import { researchSchema } from '@/lib/structured-data';
import { formatPeriod } from '@portfolio/utilities';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadResearchDetail(slug).catch(() => null);
  const research = result?.status === 'ready' ? result.data : null;

  if (!research) {
    return pageMetadata({
      title: publicCopy.sections.research,
      path: '/research',
      noIndex: true,
    });
  }

  return pageMetadata({
    title: research.seoTitle ?? research.title,
    description: research.seoDescription ?? research.summary,
    path: `/research/${research.slug}`,
    modifiedTime: research.updatedAt,
    robotsPolicy: research.robotsPolicy,
  });
}

export default async function ResearchDetailPage(props: { params: Params }) {
  await requireSection('RESEARCH');
  const { slug } = await props.params;
  const result = await loadResearchDetail(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const research = result.data;
  const [terms, seo] = await Promise.all([
    loadTaxonomyTerms('research_project', research.id),
    loadSeoContext(),
  ]);
  const taxonomy = terms.status === 'ready' ? terms.data : [];

  return (
    <article>
      <JsonLd
        data={researchSchema({ research, origin: siteOrigin(), siteName: seo.siteName })}
      />
      <PageHeader title={research.title} intro={research.summary} />

      <MetaList
        items={[
          { term: publicCopy.labels.organization, value: research.organization?.name },
          { term: publicCopy.labels.period, value: formatPeriod(research) || null },
        ]}
      />

      {research.researchAreas.length > 0 ? (
        <TagList
          tags={research.researchAreas.map((area) => area.name)}
          label={publicCopy.sections.research}
        />
      ) : null}

      {taxonomy.length > 0 ? (
        <TagList tags={taxonomy.map((term) => term.name)} label={publicCopy.labels.tags} />
      ) : null}

      <Prose markdown={research.description} />

      {research.researchQuestion ? (
        <Section id="research-question" title={publicCopy.labels.researchQuestion}>
          <Prose markdown={research.researchQuestion} />
        </Section>
      ) : null}

      {research.methodology ? (
        <Section id="research-methodology" title={publicCopy.labels.methodology}>
          <Prose markdown={research.methodology} />
        </Section>
      ) : null}

      {research.outcome ? (
        <Section id="research-outcome" title={publicCopy.labels.outcome}>
          <Prose markdown={research.outcome} />
        </Section>
      ) : null}

      {research.publications.length > 0 ? (
        <Section id="research-publications" title={publicCopy.labels.relatedPublications}>
          <ul className="link-list">
            {research.publications.map((publication) => (
              <li key={publication.id}>{publication.title}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {research.projects.length > 0 ? (
        <Section id="research-projects" title={publicCopy.labels.relatedProjects}>
          <ul className="link-list">
            {research.projects.map((project) => (
              <li key={project.id}>
                <Link href={`/projects/${project.slug}`}>{project.title}</Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <p className="section__cta">
        <Link className="button button--quiet" href="/research">
          {publicCopy.labels.backTo(publicCopy.sections.research)}
        </Link>
      </p>
    </article>
  );
}
