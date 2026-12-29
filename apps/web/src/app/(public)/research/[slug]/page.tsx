import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MetaList, PageHeader, Prose, Section, TagList } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { StructuredData } from '@/components/public/structured-data';
import { TermChips } from '@/components/public/term-chips';
import { publicCopy } from '@/lib/public-copy';
import { loadResearchDetail } from '@/lib/public-content';
import { loadTermsFor } from '@/lib/public-discovery';
import { requireSection } from '@/lib/public-guard';
import { absoluteUrl, pageMetadata } from '@/lib/seo';
import { breadcrumbSchema, creativeWorkSchema } from '@/lib/structured-data';
import { formatPeriod } from '@portfolio/utilities';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadResearchDetail(slug).catch(() => null);
  const research = result?.status === 'ready' ? result.data : null;

  if (!research) return { title: publicCopy.sections.research };

  return pageMetadata({
    path: `/research/${research.slug}`,
    title: research.title,
    description: research.summary,
    type: 'article',
    modifiedTime: research.updatedAt,
  });
}

export default async function ResearchDetailPage(props: { params: Params }) {
  await requireSection('RESEARCH');
  const { slug } = await props.params;
  const result = await loadResearchDetail(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const research = result.data;
  const terms = await loadTermsFor('RESEARCH_PROJECT', research.id);

  return (
    <article>
      <StructuredData
        data={[
          creativeWorkSchema({
            name: research.title,
            url: absoluteUrl(`/research/${research.slug}`),
            description: research.summary,
            dateCreated: research.startDate,
            keywords: terms.map((term) => term.name),
          }),
          breadcrumbSchema([
            { name: publicCopy.labels.home, url: absoluteUrl('/') },
            { name: publicCopy.sections.research, url: absoluteUrl('/research') },
            { name: research.title, url: absoluteUrl(`/research/${research.slug}`) },
          ]),
        ]}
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

      {terms.length > 0 ? <TermChips terms={terms} label={publicCopy.labels.topics} /> : null}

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
