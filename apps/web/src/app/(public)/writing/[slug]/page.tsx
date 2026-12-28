import { formatDate } from '@portfolio/utilities';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader, Prose } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { mediaAltText, mediaUrl } from '@/lib/media';
import { publicCopy } from '@/lib/public-copy';
import { loadArticle } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadArticle(slug).catch(() => null);
  const article = result?.status === 'ready' ? result.data : null;

  if (!article) return { title: publicCopy.sections.writing };

  const cover = mediaUrl(article.coverMedia);

  return {
    title: article.title,
    description: article.excerpt ?? undefined,
    alternates: { canonical: `/writing/${article.slug}` },
    openGraph: cover ? { images: [{ url: cover }] } : undefined,
  };
}

export default async function ArticlePage(props: { params: Params }) {
  await requireSection('ARTICLES');
  const { slug } = await props.params;
  const result = await loadArticle(slug);

  if (result.status === 'unavailable') return <ContentUnavailable />;
  if (!result.data) notFound();

  const article = result.data;
  const coverUrl = mediaUrl(article.coverMedia);
  const published = article.publishedAt ?? article.scheduledFor;

  return (
    <article>
      <PageHeader title={article.title} intro={article.excerpt} />

      <p className="article-meta">
        {published ? <time dateTime={published}>{formatDate(published)}</time> : null}
        {article.readingMinutes ? (
          <span>{publicCopy.labels.readingTime(article.readingMinutes)}</span>
        ) : null}
      </p>

      {coverUrl && article.coverMedia ? (
        <img
          className="article-cover"
          src={coverUrl}
          alt={mediaAltText(article.coverMedia, article.title)}
          width={1200}
          height={630}
          decoding="async"
        />
      ) : null}

      <Prose markdown={article.contentMd} className="prose--article" />

      <p className="section__cta">
        <Link className="button button--quiet" href="/writing">
          {publicCopy.labels.backTo(publicCopy.sections.writing)}
        </Link>
      </p>
    </article>
  );
}
