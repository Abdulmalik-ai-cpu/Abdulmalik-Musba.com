import type { Metadata } from 'next';
import { PageHeader, EmptyState } from '@/components/public/primitives';
import { PublicationCard } from '@/components/public/record-cards';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadPublications } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.publications,
    description: publicCopy.pageIntro.publications,
    path: '/publications',
  });
}

export default async function PublicationsPage() {
  await requireSection('PUBLICATIONS');
  const result = await loadPublications();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader
        title={publicCopy.sections.publications}
        intro={publicCopy.pageIntro.publications}
      />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.publications.heading}
          body={publicCopy.empty.publications.body}
          level={2}
        />
      ) : (
        <ul className="card-grid card-grid--1" aria-label={publicCopy.sections.publications}>
          {result.data.map((publication) => (
            <li key={publication.id}>
              <PublicationCard publication={publication} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
