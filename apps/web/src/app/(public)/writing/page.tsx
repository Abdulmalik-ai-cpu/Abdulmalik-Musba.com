import type { Metadata } from 'next';
import { EmptyState, PageHeader } from '@/components/public/primitives';
import { ArticleCard } from '@/components/public/record-cards';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy } from '@/lib/public-copy';
import { loadArticles } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: publicCopy.sections.writing,
    description: publicCopy.pageIntro.writing,
    path: '/writing',
  });
}

export default async function WritingPage() {
  await requireSection('ARTICLES');
  const result = await loadArticles();

  if (result.status === 'unavailable') return <ContentUnavailable />;

  return (
    <>
      <PageHeader title={publicCopy.sections.writing} intro={publicCopy.pageIntro.writing} />

      {result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.empty.writing.heading}
          body={publicCopy.empty.writing.body}
          level={2}
        />
      ) : (
        <ul className="card-grid card-grid--2" aria-label={publicCopy.sections.writing}>
          {result.data.map((article) => (
            <li key={article.id}>
              <ArticleCard article={article} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
