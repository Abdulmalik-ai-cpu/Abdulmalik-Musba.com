import type { SearchHit, TaxonomyEntityType } from '@portfolio/domain';
import type { SqlExecutor } from '../sql';
import { listTermsForEntities } from './taxonomy';

/**
 * Public search (§17). One query over stored full-text vectors, one gate, no fan-out to a second
 * index: a record that public pages cannot render can never appear here either.
 *
 * The gate per branch is identical to the listing queries: soft-deleted, non-public and
 * unpublished records are excluded before ranking happens.
 */

export interface SearchOptions {
  query: string;
  /** Narrow to records carrying a term with this slug (§18). */
  termSlug?: string | null;
  limit?: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const gate = (alias: string): string =>
  `${alias}.deleted_at is null and ${alias}.visibility = 'PUBLIC'
   and (${alias}.publish_state = 'PUBLISHED'
        or (${alias}.publish_state = 'SCHEDULED' and ${alias}.scheduled_for <= now()))`;

const termFilter = (alias: string, table: string, column: string): string =>
  `($2::text is null or exists (
      select 1 from ${table} tx
        join taxonomy_term tt on tt.id = tx.term_id
       where tx.${column} = ${alias}.id and tt.slug = $2 and tt.deleted_at is null))`;

interface HitRow {
  id: string;
  entityType: TaxonomyEntityType;
  title: string;
  summary: string | null;
  slug: string | null;
  occurredOn: string | null;
  rank: number;
}

export async function searchPublicContent(
  db: SqlExecutor,
  options: SearchOptions,
): Promise<SearchHit[]> {
  const query = options.query.trim();
  const termSlug = options.termSlug?.trim() || null;
  // A tag page needs no text: the term alone selects the records (§18). Otherwise a blank query
  // would return the whole corpus, which is a listing, not a search.
  if (query.length === 0 && !termSlug) return [];

  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  const result = await db.query<HitRow>(
    `with params as (
       select websearch_to_tsquery('english', $1) as tsq, $1::text as raw
     ),
     hits as (
       select p.id, 'PROJECT'::text as "entityType", p.title, p.summary, p.slug,
              p.start_date::text as "occurredOn", p.search_vector
         from project p
        where ${gate('p')} and ${termFilter('p', 'project_taxonomy', 'project_id')}
       union all
       select p.id, 'PUBLICATION', p.title, p.abstract, p.slug,
              p.start_date::text, p.search_vector
         from publication p
        where ${gate('p')} and ${termFilter('p', 'publication_taxonomy', 'publication_id')}
       union all
       select a.id, 'ARTICLE', a.title, a.excerpt, a.slug,
              to_char(coalesce(a.published_at, a.scheduled_for), 'YYYY-MM-DD'), a.search_vector
         from article a
        where ${gate('a')} and ${termFilter('a', 'article_taxonomy', 'article_id')}
       union all
       select r.id, 'RESEARCH_PROJECT', r.title, r.summary, r.slug,
              r.start_date::text, r.search_vector
         from research_project r
        where ${gate('r')} and ${termFilter('r', 'research_project_taxonomy', 'research_project_id')}
       union all
       select e.id, 'EXPERIENCE', coalesce(r.title, e.role_title), e.description, null::text,
              e.start_date::text,
              e.search_vector || setweight(to_tsvector('english'::regconfig, coalesce(r.title, '')), 'A')
         from experience e
         left join role r on r.id = e.role_id
        where ${gate('e')} and ${termFilter('e', 'experience_taxonomy', 'experience_id')}
       union all
       select d.id, 'EDUCATION', d.degree_name, d.description, null::text,
              d.start_date::text, d.search_vector
         from education d
        where ${gate('d')} and ${termFilter('d', 'education_taxonomy', 'education_id')}
       union all
       select c.id, 'ACHIEVEMENT', c.title, c.description, null::text,
              c.start_date::text, c.search_vector
         from achievement c
        where ${gate('c')} and ${termFilter('c', 'achievement_taxonomy', 'achievement_id')}
       union all
       select s.id, 'SKILL', s.name, s.description, null::text,
              s.start_date::text, s.search_vector
         from skill s
        where ${gate('s')} and ${termFilter('s', 'skill_taxonomy', 'skill_id')}
     )
     select h.id,
            h."entityType",
            h.title,
            h.summary,
            h.slug,
            h."occurredOn",
            (ts_rank(h.search_vector, params.tsq)
              + case when h.title ilike '%' || params.raw || '%' then 1 else 0 end)::float8 as rank
       from hits h, params
      where h.search_vector @@ params.tsq
         or h.title ilike '%' || params.raw || '%'
      order by rank desc, h."occurredOn" desc nulls last, h.title asc
      limit $3`,
    [query, termSlug, limit],
  );

  if (result.rows.length === 0) return [];

  const idsByType = new Map<TaxonomyEntityType, string[]>();
  for (const row of result.rows) {
    const ids = idsByType.get(row.entityType) ?? [];
    ids.push(row.id);
    idsByType.set(row.entityType, ids);
  }

  const termsByType = new Map<TaxonomyEntityType, Map<string, string[]>>();
  for (const [entityType, ids] of idsByType) {
    const grouped = await listTermsForEntities(db, entityType, ids);
    termsByType.set(
      entityType,
      new Map([...grouped].map(([id, terms]) => [id, terms.map((term) => term.name)])),
    );
  }

  return result.rows.map((row) => ({
    id: row.id,
    entityType: row.entityType,
    title: row.title,
    summary: row.summary,
    slug: row.slug,
    occurredOn: row.occurredOn,
    rank: Number(row.rank),
    terms: termsByType.get(row.entityType)?.get(row.id) ?? [],
  }));
}
