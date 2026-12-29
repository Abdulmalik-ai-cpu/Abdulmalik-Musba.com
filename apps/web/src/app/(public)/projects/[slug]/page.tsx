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
import { JsonLd } from '@/components/public/json-ld';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadProjectDetail, loadTaxonomyTerms } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { loadSeoContext, pageMetadata, siteOrigin } from '@/lib/public-seo';
import { projectSchema } from '@/lib/structured-data';
import { formatPeriod } from '@portfolio/utilities';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadProjectDetail(slug).catch(() => null);
  const project = result?.status === 'ready' ? result.data : null;

  if (!project) {
    return pageMetadata({ title: publicCopy.sections.projects, path: '/projects', noIndex: true });
  }

  return pageMetadata({
    title: project.seoTitle ?? project.title,
    description: project.seoDescription ?? project.summary,
    path: `/projects/${project.slug}`,
    modifiedTime: project.updatedAt,
    robotsPolicy: project.robotsPolicy,
  });
}

export default async function ProjectDetailPage(props: { params: Params }) {
  await requireSection('PROJECTS');
  const { slug } = await props.params;
  const result = await loadProjectDetail(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const project = result.data;
  const [terms, seo] = await Promise.all([
    loadTaxonomyTerms('project', project.id),
    loadSeoContext(),
  ]);
  const taxonomy = terms.status === 'ready' ? terms.data : [];

  return (
    <article>
      <JsonLd
        data={projectSchema({ project, origin: siteOrigin(), siteName: seo.siteName })}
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

      {taxonomy.length > 0 ? (
        <Section id="project-taxonomy" title={publicCopy.labels.tags}>
          <TagList tags={taxonomy.map((term) => term.name)} label={publicCopy.labels.tags} />
        </Section>
      ) : null}

      {project.technologies.length > 0 ? (
        <Section id="project-technologies" title={publicCopy.labels.technologies}>
          <TagList tags={project.technologies} label={publicCopy.labels.technologies} />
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
