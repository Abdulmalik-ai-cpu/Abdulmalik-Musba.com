import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/public/primitives';
import { ContentUnavailable } from '@/components/public/states';
import { publicCopy, valueLabels } from '@/lib/public-copy';
import { loadSearchResults } from '@/lib/public-content';
import { requireSection } from '@/lib/public-guard';
import { pageMetadata } from '@/lib/public-seo';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const SEARCH_TITLE = publicCopy.sections.search;
const SEARCH_INTRO = publicCopy.pageIntro.search;

function queryFrom(params: Record<string, string | string[] | undefined>): string {
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  return (raw ?? '').trim().slice(0, 200);
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const query = queryFrom(await props.searchParams);

  return pageMetadata({
    title: SEARCH_TITLE,
    description: SEARCH_INTRO,
    path: '/search',
    // A results list is a view of other pages; it must not compete with them in an index (§89).
    noIndex: query !== '',
  });
}

/**
 * Public search (§17). A plain GET form keeps the page usable without JavaScript, and every row
 * comes from the gated search view, so drafts and private records cannot appear here.
 */
export default async function SearchPage(props: PageProps) {
  await requireSection('SEARCH');
  const query = queryFrom(await props.searchParams);
  const result = query === '' ? null : await loadSearchResults(query);

  return (
    <>
      <PageHeader title={SEARCH_TITLE} intro={SEARCH_INTRO} />

      <form className="search-form" action="/search" method="get" role="search">
        <label className="field" htmlFor="search-q">
          {publicCopy.search.label}
          <input
            id="search-q"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={200}
            placeholder={publicCopy.search.placeholder}
          />
        </label>
        <button className="button" type="submit">
          {publicCopy.search.submit}
        </button>
      </form>

      {result === null ? (
        <p className="muted" role="status">
          {publicCopy.search.prompt}
        </p>
      ) : result.status === 'unavailable' ? (
        <ContentUnavailable />
      ) : result.data.length === 0 ? (
        <EmptyState
          heading={publicCopy.search.noResults(query)}
          body={publicCopy.search.noResultsBody}
          level={2}
        />
      ) : (
        <section aria-labelledby="search-results-heading">
          <h2 id="search-results-heading" className="visually-hidden">
            {publicCopy.search.resultsFor(query, result.data.length)}
          </h2>
          <p className="muted">{publicCopy.search.resultsFor(query, result.data.length)}</p>
          <ol className="search-results">
            {result.data.map((row) => (
              <li key={`${row.entityType}-${row.entityId}`} className="search-result">
                <p className="small muted">
                  {valueLabels.searchType[
                    row.entityType as keyof typeof valueLabels.searchType
                  ] ?? row.entityType}
                </p>
                <h3 className="search-result__title">
                  <Link href={row.url}>{row.title}</Link>
                </h3>
                {row.snippet || row.summary ? (
                  <p className="search-result__snippet">{row.snippet || row.summary}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
