import type { SearchHit } from '@portfolio/domain';
import { formatDate } from '@portfolio/utilities';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/public/primitives';
import { SearchForm } from '@/components/public/search-form';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { loadTermsBySlug, searchContent } from '@/lib/public-discovery';
import { requireSection } from '@/lib/public-guard';
import { searchHitHref } from '@/lib/public-links';
import { pageMetadata } from '@/lib/seo';

const MIN_QUERY = 2;
const MAX_QUERY = 120;

type SearchParams = Promise<{ q?: string | string[]; term?: string | string[] }>;

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/**
 * Search results are intentionally NOINDEX (§89): every result already has a canonical page, and
 * indexing `/search?q=…` would create an unbounded set of duplicates.
 */
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: '/search',
    title: publicCopy.search.title,
    description: publicCopy.search.intro,
    noindex: true,
  });
}

function ResultItem({ hit }: { hit: SearchHit }) {
  const type = valueLabels.searchResultType[hit.entityType];

  return (
    <li className="search-result">
      <h2 className="search-result__title">
        <Link href={searchHitHref(hit)}>{hit.title}</Link>
      </h2>
      <p className="search-result__meta muted">
        <span>{type}</span>
        {hit.occurredOn ? (
          <>
            {' · '}
            <time dateTime={hit.occurredOn}>{formatDate(hit.occurredOn)}</time>
          </>
        ) : null}
      </p>
      {hit.summary ? <p className="search-result__summary">{hit.summary}</p> : null}
      {hit.terms.length > 0 ? (
        <ul className="tag-list" aria-label={publicCopy.labels.keywords}>
          {hit.terms.map((term) => (
            <li key={term} className="tag">
              {term}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  await requireSection('SEARCH');

  const params = await searchParams;
  const query = firstValue(params.q).trim().slice(0, MAX_QUERY);
  const termSlug = firstValue(params.term).trim().slice(0, 160) || null;
  const terms = termSlug ? await loadTermsBySlug(termSlug) : [];
  const termNames = terms.map((term) => term.name);

  const hasText = query.length >= MIN_QUERY;
  const browsingTerm = termNames.length > 0;
  const searching = hasText || browsingTerm;
  const tooShort = query.length > 0 && !hasText;

  const result = searching ? await searchContent({ query, termSlug }) : null;

  return (
    <>
      <PageHeader title={publicCopy.search.title} intro={publicCopy.search.intro} />

      <SearchForm query={query} term={browsingTerm ? termSlug : null} />

      {browsingTerm ? (
        <p className="muted">
          {publicCopy.search.tagFilter(termNames.join(', '))}{' '}
          <Link href="/search">{publicCopy.search.clear}</Link>
        </p>
      ) : null}

      {result?.status === 'unavailable' ? <ContentUnavailable /> : null}

      {result?.status === 'ready' ? (
        result.data.length === 0 ? (
          <EmptyState
            heading={
              browsingTerm && !hasText
                ? publicCopy.search.emptyRegister.heading
                : publicCopy.search.noResults.heading
            }
            body={
              browsingTerm && !hasText
                ? publicCopy.search.emptyRegister.body
                : publicCopy.search.noResults.body
            }
            level={2}
          />
        ) : (
          <section className="section" aria-labelledby="search-results">
            <div className="section__head">
              <h2 id="search-results" className="section__title">
                {hasText
                  ? publicCopy.search.resultsFor(query)
                  : publicCopy.search.tagFilter(termNames.join(', '))}
              </h2>
              <p className="muted">{publicCopy.search.resultCount(result.data.length)}</p>
            </div>
            <ol className="search-results">
              {result.data.map((hit) => (
                <ResultItem key={`${hit.entityType}-${hit.id}`} hit={hit} />
              ))}
            </ol>
          </section>
        )
      ) : null}

      {!searching && !tooShort ? <p className="muted">{publicCopy.search.prompt}</p> : null}
      {tooShort ? <p className="muted">{publicCopy.search.tooShort}</p> : null}
    </>
  );
}
