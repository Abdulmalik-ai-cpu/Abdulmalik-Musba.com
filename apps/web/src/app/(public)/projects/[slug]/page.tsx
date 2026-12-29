import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  EmptyState,
  MetaList,
  PageHeader,
  Prose,
  Section,
  TagList,
} from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { StructuredData } from '@/components/public/structured-data';
import { TermChips } from '@/components/public/term-chips';
import { publicCopy } from '@/lib/public-copy';
import { loadProjectDetail } from '@/lib/public-content';
import { loadTermsFor } from '@/lib/public-discovery';
import { requireSection } from '@/lib/public-guard';
import { absoluteUrl, pageMetadata } from '@/lib/seo';
import { breadcrumbSchema, creativeWorkSchema } from '@/lib/structured-data';
import { formatPeriod } from '@portfolio/utilities';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadProjectDetail(slug).catch(() => null);
  const project = result?.status === 'ready' ? result.data : null;

  if (!project) return { title: publicCopy.sections.projects };

  return pageMetadata({
    path: `/projects/${project.slug}`,
    title: project.title,
    description: project.summary,
    type: 'article',
    modifiedTime: project.updatedAt,
  });
}

export default async function ProjectDetailPage(props: { params: Params }) {
  await requireSection('PROJECTS');
  const { slug } = await props.params;
  const result = await loadProjectDetail(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const project = result.data;
  const terms = await loadTermsFor('PROJECT', project.id);

  return (
    <article>
      <StructuredData
        data={[
          creativeWorkSchema({
            name: project.title,
            url: absoluteUrl(`/projects/${project.slug}`),
            description: project.summary,
            dateCreated: project.startDate,
            keywords: terms.map((term) => term.name),
            codeRepository: project.repositoryUrl,
          }),
          breadcrumbSchema([
            { name: publicCopy.labels.home, url: absoluteUrl('/') },
            { name: publicCopy.sections.projects, url: absoluteUrl('/projects') },
            { name: project.title, url: absoluteUrl(`/projects/${project.slug}`) },
          ]),
        ]}
      />

      <PageHeader title={project.title} intro={project.summary} />

      <MetaList
        items={[
          { term: publicCopy.labels.role, value: project.roleTitle },
          { term: publicCopy.labels.organization, value: project.organization?.name },
          { term: publicCopy.labels.period, value: formatPeriod(project) || null },
          {
            term: publicCopy.labels.repository,
            value: project.repositoryUrl ? (
              <a href={project.repositoryUrl} rel="noopener noreferrer" target="_blank">
                {project.repositoryUrl}
              </a>
            ) : null,
          },
          {
            term: publicCopy.labels.liveSite,
            value: project.liveUrl ? (
              <a href={project.liveUrl} rel="noopener noreferrer" target="_blank">
                {project.liveUrl}
              </a>
            ) : null,
          },
        ]}
      />

      <Prose markdown={project.description} />

      {project.outcome ? (
        <Section id="project-outcome" title={publicCopy.labels.outcome}>
          <Prose markdown={project.outcome} />
        </Section>
      ) : null}

      {project.lessonsLearned ? (
        <Section id="project-lessons" title={publicCopy.labels.lessonsLearned}>
          <Prose markdown={project.lessonsLearned} />
        </Section>
      ) : null}

      {project.technologies.length > 0 ? (
        <Section id="project-technologies" title={publicCopy.labels.technologies}>
          <TagList tags={project.technologies} label={publicCopy.labels.technologies} />
        </Section>
      ) : null}

      {terms.length > 0 ? (
        <Section id="project-terms" title={publicCopy.labels.topics}>
          <TermChips terms={terms} label={publicCopy.labels.topics} />
        </Section>
      ) : null}

      {project.research.length > 0 ? (
        <Section id="project-research" title={publicCopy.labels.relatedResearch}>
          <ul className="link-list">
            {project.research.map((research) => (
              <li key={research.id}>
                <Link href={`/research/${research.slug}`}>{research.title}</Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {project.publications.length > 0 ? (
        <Section id="project-publications" title={publicCopy.labels.relatedPublications}>
          <ul className="link-list">
            {project.publications.map((publication) => (
              <li key={publication.id}>{publication.title}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {project.description === null &&
      project.outcome === null &&
      project.research.length === 0 &&
      project.publications.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.projects.heading}
          body={publicCopy.empty.projects.body}
          level={2}
        />
      ) : null}

      <p className="section__cta">
        <Link className="button button--quiet" href="/projects">
          {publicCopy.labels.backTo(publicCopy.sections.projects)}
        </Link>
      </p>
    </article>
  );
}
