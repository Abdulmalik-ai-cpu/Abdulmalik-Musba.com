import { formatDate } from '@portfolio/utilities';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader, Prose, Section, TagList } from '@/components/public/primitives';
import { JsonLd } from '@/components/public/json-ld';
import { ContentUnavailable } from '@/components/public/states';
import { loadIdentity } from '@/lib/identity';
import { mediaAltText, mediaUrl } from '@/lib/media';
import { publicCopy } from '@/lib/public-copy';
import { loadArticle, loadTaxonomyTerms } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { loadSeoContext, pageMetadata, siteOrigin } from '@/lib/public-seo';
import { articleSchema } from '@/lib/structured-data';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  const { slug } = await props.params;
  const result = await loadArticle(slug).catch(() => null);
  const article = result?.status === 'ready' ? result.data : null;

  if (!article) {
    return pageMetadata({
      title: publicCopy.sections.writing,
      path: '/writing',
      noIndex: true,
    });
  }

  return pageMetadata({
    title: article.seoTitle ?? article.title,
    description: article.seoDescription ?? article.excerpt,
    path: `/writing/${article.slug}`,
    type: 'article',
    publishedTime: article.publishedAt ?? article.scheduledFor,
    modifiedTime: article.updatedAt,
    imageUrl: mediaUrl(article.coverMedia),
    imageAlt: article.coverMedia ? mediaAltText(article.coverMedia, article.title) : null,
    robotsPolicy: article.robotsPolicy,
  });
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
  const [terms, seo, identity] = await Promise.all([
    loadTaxonomyTerms('article', article.id),
    loadSeoContext(),
    loadIdentity(),
  ]);
  const taxonomy = terms.status === 'ready' ? terms.data : [];
  const author =
    identity.status === 'ready'
      ? (identity.identity?.person.displayName ?? identity.identity?.person.fullName ?? null)
      : null;

  return (
    <article>
      <JsonLd
        data={articleSchema({
          article,
          origin: siteOrigin(),
          siteName: seo.siteName,
          authorName: author,
          imageUrl: coverUrl ? `${siteOrigin()}${coverUrl}` : null,
        })}
      />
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

      {taxonomy.length > 0 ? (
        <Section id="article-taxonomy" title={publicCopy.labels.tags}>
          <TagList tags={taxonomy.map((term) => term.name)} label={publicCopy.labels.tags} />
        </Section>
      ) : null}

      <p className="section__cta">
        <Link className="button button--quiet" href="/writing">
          {publicCopy.labels.backTo(publicCopy.sections.writing)}
        </Link>
      </p>
    </article>
  );
}
