import type { Metadata } from 'next';
import { EmptyState, PageHeader } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { Timeline } from '@/components/public/timeline';
import { publicCopy } from '@/lib/public-copy';
import { loadTimelineNodes } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.timeline,
    description: publicCopy.pageIntro.timeline,
    path: '/timeline',
  });
}

export default async function TimelinePage() {
  await requireSection('TIMELINE');
  const result = await loadTimelineNodes();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader title={publicCopy.sections.timeline} intro={publicCopy.pageIntro.timeline} />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.timeline.heading}
          body={publicCopy.empty.timeline.body}
          level={2}
        />
      ) : (
        <Timeline nodes={result.data} />
      )}
    </>
  );
}
