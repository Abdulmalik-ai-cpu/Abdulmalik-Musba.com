import type { TaxonomyEntityType, TaxonomyTerm } from '@portfolio/domain';
import type { SqlExecutor } from '../sql';

/**
 * Public reads for the shared vocabulary (§18). Terms are visible to everybody: they describe
 * content, they never reveal it. An assignment only ever appears next to a record the caller
 * already proved is public.
 */

export interface TermListOptions {
  kind?: TaxonomyTerm['kind'];
  limit?: number;
}

const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;

interface TermRow {
  id: string;
  kind: TaxonomyTerm['kind'];
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  displayOrder: number;
  isFeatured: boolean;
}

function toTerm(row: TermRow): TaxonomyTerm {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    slug: row.slug,
    description: row.description,
    parentId: row.parentId,
    displayOrder: row.displayOrder,
    isFeatured: row.isFeatured,
  };
}

export async function listPublicTerms(
  db: SqlExecutor,
  options: TermListOptions = {},
): Promise<TaxonomyTerm[]> {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const result = await db.query<TermRow>(
    `select id, kind, name, slug, description,
            parent_id as "parentId", display_order as "displayOrder",
            is_featured as "isFeatured"
       from taxonomy_term
      where deleted_at is null
        and ($1::text is null or kind = $1::taxonomy_kind)
      order by kind asc, display_order asc, name asc
      limit $2`,
    [options.kind ?? null, limit],
  );

  return result.rows.map(toTerm);
}

export async function listTermsBySlug(db: SqlExecutor, slug: string): Promise<TaxonomyTerm[]> {
  const result = await db.query<TermRow>(
    `select id, kind, name, slug, description,
            parent_id as "parentId", display_order as "displayOrder",
            is_featured as "isFeatured"
       from taxonomy_term
      where slug = $1 and deleted_at is null
      order by kind asc, name asc`,
    [slug],
  );

  return result.rows.map(toTerm);
}

/** Join tables are per content type, so the mapping lives here instead of in the vocabulary. */
const assignmentTables: Record<TaxonomyEntityType, { table: string; column: string }> = {
  PROJECT: { table: 'project_taxonomy', column: 'project_id' },
  PUBLICATION: { table: 'publication_taxonomy', column: 'publication_id' },
  ARTICLE: { table: 'article_taxonomy', column: 'article_id' },
  RESEARCH_PROJECT: {
    table: 'research_project_taxonomy',
    column: 'research_project_id',
  },
  EXPERIENCE: { table: 'experience_taxonomy', column: 'experience_id' },
  EDUCATION: { table: 'education_taxonomy', column: 'education_id' },
  ACHIEVEMENT: { table: 'achievement_taxonomy', column: 'achievement_id' },
  SKILL: { table: 'skill_taxonomy', column: 'skill_id' },
  PAGE: { table: 'page_taxonomy', column: 'page_id' },
};

export async function listTermsForEntity(
  db: SqlExecutor,
  entityType: TaxonomyEntityType,
  entityId: string,
): Promise<TaxonomyTerm[]> {
  const byId = await listTermsForEntities(db, entityType, [entityId]);
  return byId.get(entityId) ?? [];
}

/** One query for a whole listing page instead of one per card. */
export async function listTermsForEntities(
  db: SqlExecutor,
  entityType: TaxonomyEntityType,
  entityIds: readonly string[],
): Promise<Map<string, TaxonomyTerm[]>> {
  const grouped = new Map<string, TaxonomyTerm[]>();
  if (entityIds.length === 0) return grouped;

  const target = assignmentTables[entityType];
  const result = await db.query<TermRow & { entityId: string }>(
    `select a.${target.column} as "entityId",
            t.id, t.kind, t.name, t.slug, t.description,
            t.parent_id as "parentId", t.display_order as "displayOrder",
            t.is_featured as "isFeatured"
       from ${target.table} a
       join taxonomy_term t on t.id = a.term_id
      where a.${target.column} = any($1::uuid[])
        and t.deleted_at is null
      order by t.kind asc, t.display_order asc, t.name asc`,
    [entityIds],
  );

  for (const row of result.rows) {
    const list = grouped.get(row.entityId) ?? [];
    list.push(toTerm(row));
    grouped.set(row.entityId, list);
  }
  return grouped;
}
