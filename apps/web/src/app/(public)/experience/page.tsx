import type { Metadata } from 'next';
import { PageHeader, EmptyState } from '@/components/public/primitives';
import { ExperienceItem } from '@/components/public/records';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadExperience } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.experience,
    description: publicCopy.pageIntro.experience,
    path: '/experience',
  });
}

export default async function ExperiencePage() {
  await requireSection('EXPERIENCE');
  const result = await loadExperience();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader title={publicCopy.sections.experience} intro={publicCopy.pageIntro.experience} />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.experience.heading}
          body={publicCopy.empty.experience.body}
          level={2}
        />
      ) : (
        <ol className="entry-list">
          {result.data.map((entry) => (
            <li key={entry.id}>
              <ExperienceItem entry={entry} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
