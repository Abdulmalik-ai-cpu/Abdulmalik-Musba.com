import type { Metadata } from 'next';
import { PageHeader, EmptyState } from '@/components/public/primitives';
import { EducationItem } from '@/components/public/records';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadEducation } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.education,
    description: publicCopy.pageIntro.education,
    path: '/education',
  });
}

export default async function EducationPage() {
  await requireSection('EDUCATION');
  const result = await loadEducation();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader title={publicCopy.sections.education} intro={publicCopy.pageIntro.education} />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.education.heading}
          body={publicCopy.empty.education.body}
          level={2}
        />
      ) : (
        <ol className="entry-list">
          {result.data.map((entry) => (
            <li key={entry.id}>
              <EducationItem entry={entry} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
