import type { Redirect, SeoRecord } from '@portfolio/domain';
import type { SqlExecutor } from '../sql';

/**
 * Permanent links and metadata overrides (§26, §51, §89).
 *
 * A redirect row is written when a slug changes and read by the public catch-all; an SEO row
 * overrides the title, description, share image, canonical URL or indexing policy of a page.
 * Both are absent by default, and absence means "the page decides for itself".
 */

interface SeoRow {
  id: string;
  path: string;
  title: string | null;
  description: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogMediaId: string | null;
  canonicalOverride: string | null;
  robotsPolicy: SeoRecord['robotsPolicy'];
  createdAt: Date;
  updatedAt: Date;
}

function toSeoRecord(row: SeoRow): SeoRecord {
  return {
    id: row.id,
    path: row.path,
    title: row.title,
    description: row.description,
    ogTitle: row.ogTitle,
    ogDescription: row.ogDescription,
    ogMediaId: row.ogMediaId,
    canonicalOverride: row.canonicalOverride,
    robotsPolicy: row.robotsPolicy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getSeoRecord(db: SqlExecutor, path: string): Promise<SeoRecord | null> {
  const result = await db.query<SeoRow>(
    `select id, path, title, description,
            og_title as "ogTitle", og_description as "ogDescription",
            og_media_id as "ogMediaId", canonical_override as "canonicalOverride",
            robots_policy as "robotsPolicy", created_at as "createdAt", updated_at as "updatedAt"
       from seo_record
      where path = $1 and deleted_at is null
      limit 1`,
    [path],
  );
  const row = result.rows[0];
  return row ? toSeoRecord(row) : null;
}

export async function listSeoRecords(db: SqlExecutor): Promise<SeoRecord[]> {
  const result = await db.query<SeoRow>(
    `select id, path, title, description,
            og_title as "ogTitle", og_description as "ogDescription",
            og_media_id as "ogMediaId", canonical_override as "canonicalOverride",
            robots_policy as "robotsPolicy", created_at as "createdAt", updated_at as "updatedAt"
       from seo_record
      where deleted_at is null
      order by path asc`,
  );
  return result.rows.map(toSeoRecord);
}

interface RedirectRow {
  id: string;
  fromPath: string;
  toPath: string;
  kind: Redirect['kind'];
  reason: string | null;
  isActive: boolean;
  hitCount: number;
  lastHitAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function toRedirect(row: RedirectRow): Redirect {
  return {
    id: row.id,
    fromPath: row.fromPath,
    toPath: row.toPath,
    kind: row.kind,
    reason: row.reason,
    isActive: row.isActive,
    hitCount: Number(row.hitCount),
    lastHitAt: row.lastHitAt ? row.lastHitAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listRedirects(db: SqlExecutor): Promise<Redirect[]> {
  const result = await db.query<RedirectRow>(
    `select id, from_path as "fromPath", to_path as "toPath", kind, reason,
            is_active as "isActive", hit_count as "hitCount", last_hit_at as "lastHitAt",
            created_at as "createdAt", updated_at as "updatedAt"
       from redirect
      where deleted_at is null
      order by from_path asc`,
  );
  return result.rows.map(toRedirect);
}

export interface ResolvedRedirect {
  toPath: string;
  kind: Redirect['kind'];
}

/**
 * Answers "did this URL move?" and records the hit. The update and the lookup are one statement
 * so a redirect that fires is visible in its own history (§51).
 */
export async function resolveRedirect(
  db: SqlExecutor,
  path: string,
): Promise<ResolvedRedirect | null> {
  const result = await db.query<{ toPath: string; kind: Redirect['kind'] }>(
    `update redirect
        set hit_count = hit_count + 1, last_hit_at = now()
      where from_path = $1 and is_active and deleted_at is null
      returning to_path as "toPath", kind`,
    [path],
  );
  const row = result.rows[0];
  return row ? { toPath: row.toPath, kind: row.kind } : null;
}

export interface RedirectInput {
  fromPath: string;
  toPath: string;
  kind: Redirect['kind'];
  reason: string | null;
  createdBy: string | null;
}

/**
 * Called when a slug changes. One source path has one destination: a newer move replaces the
 * earlier one rather than creating an ambiguous second row.
 */
export async function recordRedirect(db: SqlExecutor, input: RedirectInput): Promise<void> {
  if (input.fromPath === input.toPath) return;
  await db.query(
    `insert into redirect (from_path, to_path, kind, reason, created_by)
     values ($1, $2, $3, $4, $5)
     on conflict (from_path) where deleted_at is null
     do update set to_path = excluded.to_path, kind = excluded.kind,
                   reason = excluded.reason, is_active = true`,
    [input.fromPath, input.toPath, input.kind, input.reason, input.createdBy],
  );
}

/** The path that is current again must not keep an older redirect pointing away from it. */
export async function deactivateRedirectsFrom(db: SqlExecutor, path: string): Promise<void> {
  await db.query(
    `update redirect
        set is_active = false
      where from_path = $1 and is_active and deleted_at is null`,
    [path],
  );
}

export interface ContentSitemapRow {
  path: string;
  lastModified: string;
  priority: number;
}

/**
 * Every public detail URL the database knows about (§26). Index routes are added by the web layer,
 * which owns the route list; this query only offers pages that exist and may be indexed.
 */
export async function listContentSitemapRows(db: SqlExecutor): Promise<ContentSitemapRow[]> {
  const result = await db.query<ContentSitemapRow>(
    `select '/projects/' || p.slug as path,
            to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "lastModified",
            0.8::float8 as priority
       from project p
      where p.deleted_at is null and p.visibility = 'PUBLIC'
        and (p.publish_state = 'PUBLISHED' or (p.publish_state = 'SCHEDULED' and p.scheduled_for <= now()))
     union all
     select '/research/' || r.slug,
            to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            0.8::float8
       from research_project r
      where r.deleted_at is null and r.visibility = 'PUBLIC'
        and (r.publish_state = 'PUBLISHED' or (r.publish_state = 'SCHEDULED' and r.scheduled_for <= now()))
     union all
     select '/writing/' || a.slug,
            to_char(coalesce(a.published_at, a.updated_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            0.7::float8
       from article a
      where a.deleted_at is null and a.visibility = 'PUBLIC'
        and (a.publish_state = 'PUBLISHED' or (a.publish_state = 'SCHEDULED' and a.scheduled_for <= now()))
     union all
     select '/publications/' || p.slug,
            to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            0.7::float8
       from publication p
      where p.deleted_at is null and p.visibility = 'PUBLIC'
        and (p.publish_state = 'PUBLISHED' or (p.publish_state = 'SCHEDULED' and p.scheduled_for <= now()))
     union all
     select '/pages/' || g.slug,
            to_char(g.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            0.6::float8
       from page g
      where g.deleted_at is null and g.kind = 'CUSTOM'
        and (g.publish_state = 'PUBLISHED' or (g.publish_state = 'SCHEDULED' and g.scheduled_for <= now()))
     order by 1`,
  );
  return result.rows;
}
