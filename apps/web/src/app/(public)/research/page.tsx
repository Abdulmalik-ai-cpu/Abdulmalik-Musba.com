import type { Metadata } from 'next';
import { EmptyState, PageHeader, Section } from '@/components/public/primitives';
import { ResearchCard } from '@/components/public/record-cards';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadResearch, loadResearchAreas } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.research,
    description: publicCopy.pageIntro.research,
    path: '/research',
  });
}

export default async function ResearchPage() {
  await requireSection('RESEARCH');
  const [research, areas] = await Promise.all([loadResearch(), loadResearchAreas()]);

  if (research.status === 'unavailable') return <ContentUnavailable />;

  const areasData = areas.status === 'ready' ? areas.data : [];

  return (
    <>
      <PageHeader title={publicCopy.sections.research} intro={publicCopy.pageIntro.research} />

      {areasData.length > 0 ? (
        <Section id="research-interests" title={publicCopy.sections.researchInterests}>
          <ul className="tag-list">
            {areasData.map((area) => (
              <li key={area.id} className="tag" title={area.description ?? undefined}>
                {area.name}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {research.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.research.heading}
          body={publicCopy.empty.research.body}
          level={2}
        />
      ) : (
        <ul className="card-grid card-grid--2" aria-label={publicCopy.sections.research}>
          {research.data.map((project) => (
            <li key={project.id}>
              <ResearchCard research={project} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
