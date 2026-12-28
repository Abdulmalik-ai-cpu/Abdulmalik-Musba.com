import type { Metadata } from 'next';
import { PageHeader, EmptyState } from '@/components/public/primitives';
import { ProjectCard } from '@/components/public/record-cards';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadProjects } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';

export const metadata: Metadata = {
  title: publicCopy.sections.projects,
  alternates: { canonical: '/projects' },
};

export default async function ProjectsPage() {
  await requireSection('PROJECTS');
  const result = await loadProjects();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader title={publicCopy.sections.projects} intro={publicCopy.pageIntro.projects} />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.projects.heading}
          body={publicCopy.empty.projects.body}
          level={2}
        />
      ) : (
        <ul className="card-grid card-grid--2" aria-label={publicCopy.sections.projects}>
          {result.data.map((project) => (
            <li key={project.id}>
              <ProjectCard project={project} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
