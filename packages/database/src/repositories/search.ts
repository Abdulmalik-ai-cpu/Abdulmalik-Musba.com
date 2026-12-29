import type { SiteSection, TaxonomyVocabulary } from '@portfolio/domain';
import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';

/**
 * Public search (§17). Every row comes from `public_search_document`, a view whose every branch
 * applies the visibility, soft-delete and publishing gates, so a private or draft record can never
 * be returned here even if a caller forgets a filter.
 */

export interface SearchResult {
  entityType: string;
  entityId: string;
  title: string;
  summary: string;
  url: string;
  section: SiteSection | null;
  snippet: string;
  publishedAt: string | null;
}

interface SearchRow extends QueryResultRow {
  entityType: string;
  entityId: string;
  title: string;
  summary: string;
  url: string;
  section: SiteSection | null;
  snippet: string;
  publishedAt: Date | null;
}

export interface SearchOptions {
  /** Enabled section switches. Pages without a section are always eligible. */
  sections?: readonly SiteSection[];
  limit?: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function searchPublicContent(
  db: SqlExecutor,
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const term = query.trim().slice(0, 200);
  if (term === '') return [];

  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const sections = options.sections ? [...options.sections] : null;

  const result = await db.query<SearchRow>(
    `with search_query as (select websearch_to_tsquery('english', $1) as query)
     select
       d.entity_type as "entityType",
       d.entity_id as "entityId",
       d.title,
       d.summary,
       d.url,
       d.section,
       coalesce(nullif(d.summary, ''), left(d.body, 240)) as snippet,
       d.published_at as "publishedAt",
       ts_rank(
         setweight(to_tsvector('english', d.title), 'A') ||
         setweight(to_tsvector('english', d.body), 'B'),
         search_query.query
       ) as rank,
       (
         setweight(to_tsvector('english', d.title), 'A') ||
         setweight(to_tsvector('english', d.body), 'B')
       ) @@ search_query.query as matched
     from public_search_document d, search_query
     where (
         (
           setweight(to_tsvector('english', d.title), 'A') ||
           setweight(to_tsvector('english', d.body), 'B')
         ) @@ search_query.query
         or strpos(lower(d.title), lower($2)) > 0
         or strpos(lower(d.body), lower($2)) > 0
       )
       and ($3::text[] is null or d.section is null or d.section::text = any($3::text[]))
     order by matched desc, rank desc, d.published_at desc nulls last, d.title
     limit $4`,
    [term, term, sections, limit],
  );

  return result.rows.map((row) => ({
    entityType: row.entityType,
    entityId: row.entityId,
    title: row.title,
    summary: row.summary,
    url: row.url,
    section: row.section,
    snippet: row.snippet.trim(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
  }));
}

/* --------------------------------------------------------------- taxonomy (§18) */

export interface PublicTaxonomyTerm {
  id: string;
  vocabulary: TaxonomyVocabulary;
  name: string;
  slug: string;
}

export async function getPublicTaxonomyTerms(
  db: SqlExecutor,
  entityType: string,
  entityId: string,
): Promise<PublicTaxonomyTerm[]> {
  const result = await db.query<PublicTaxonomyTerm>(
    `select t.id, t.vocabulary::text as vocabulary, t.name, t.slug
       from content_taxonomy ct
       join taxonomy_term t on t.id = ct.term_id
      where ct.entity_type = $1 and ct.entity_id = $2
        and t.visibility = 'PUBLIC' and t.deleted_at is null
      order by t.vocabulary, t.display_order, t.name`,
    [entityType, entityId],
  );
  return result.rows;
}

/* ------------------------------------------------------------ sitemap (§26, §50) */

export interface SitemapEntry {
  url: string;
  updatedAt: string | null;
  entityType: string;
}

/**
 * The public, indexable addresses. Only records with their own page are listed; listing pages are
 * added by the sitemap route from the same section switches the menus use.
 */
export async function listPublicSitemapEntries(db: SqlExecutor): Promise<SitemapEntry[]> {
  const result = await db.query<{ url: string; updatedAt: Date | null; entityType: string }>(
    `with hidden as (
       select 'project' as entity_type, id from project where robots_policy = 'NOINDEX'
       union all
       select 'research_project', id from research_project where robots_policy = 'NOINDEX'
       union all
       select 'publication', id from publication where robots_policy = 'NOINDEX'
       union all
       select 'article', id from article where robots_policy = 'NOINDEX'
       union all
       select 'page', id from page where robots_policy = 'NOINDEX'
     )
     select url, max(updated_at) as "updatedAt", entity_type as "entityType"
       from public_search_document d
      where entity_type in ('project', 'research_project', 'publication', 'article', 'page')
        and not exists (
          select 1 from hidden h where h.entity_type = d.entity_type and h.id = d.entity_id
        )
      group by url, entity_type
      order by url`,
  );

  return result.rows.map((row) => ({
    url: row.url,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    entityType: row.entityType,
  }));
}
