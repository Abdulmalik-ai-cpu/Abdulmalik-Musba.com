import { getAppliedMigrations } from '../migrations';
import type { SqlExecutor } from '../sql';

/**
 * Structured personal-data export (§69, §70, §102). The list is deliberately explicit: public
 * content, private owner records, media metadata, relationships and publication history leave
 * the application, while administrative credentials, contact messages, analytics and error rows
 * stay behind.
 */
export const CONTENT_EXPORT_TABLES = [
  'person',
  'person_biography',
  'person_language',
  'private_personal_data',
  'external_profile',
  'external_link',
  'organization',
  'education',
  'experience',
  'role',
  'project',
  'research_area',
  'research_project',
  'publication',
  'skill_category',
  'skill',
  'achievement',
  'article',
  'timeline_entry',
  'page',
  'page_section',
  'navigation_item',
  'taxonomy_term',
  'project_taxonomy',
  'research_project_taxonomy',
  'publication_taxonomy',
  'article_taxonomy',
  'achievement_taxonomy',
  'education_taxonomy',
  'experience_taxonomy',
  'skill_taxonomy',
  'page_taxonomy',
  'project_research',
  'project_publication',
  'experience_project',
  'project_skill',
  'publication_research',
  'achievement_project',
  'research_project_area',
  'media_asset',
  'media_link',
  'document',
  'seo_record',
  'redirect',
  'revision',
  'site_setting',
  'section_setting',
  'integration',
] as const;

export interface ContentExport {
  format: 'portfolio-export/v1';
  exportedAt: string;
  schemaMigrations: {
    version: string;
    name: string;
    checksum: string;
    appliedAt: string;
  }[];
  tables: Record<string, unknown[]>;
  counts: Record<string, number>;
  notes: string[];
}

const SAFE_TABLE = /^[a-z][a-z0-9_]+$/;

export async function exportContent(db: SqlExecutor): Promise<ContentExport> {
  const tables: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};

  for (const table of CONTENT_EXPORT_TABLES) {
    if (!SAFE_TABLE.test(table)) throw new Error(`Unsafe export table: ${table}`);
    const result = await db.query<{ rows: unknown[] }>(
      `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as rows from ${table} t`,
    );
    const rows = result.rows[0]?.rows ?? [];
    tables[table] = rows;
    counts[table] = rows.length;
  }

  const migrations = await getAppliedMigrations(db);

  return {
    format: 'portfolio-export/v1',
    exportedAt: new Date().toISOString(),
    schemaMigrations: [...migrations.values()].map((migration) => ({
      version: migration.version,
      name: migration.name,
      checksum: migration.checksum,
      appliedAt: migration.appliedAt.toISOString(),
    })),
    tables,
    counts,
    notes: [
      'This export contains structured content and relationships, not binary media files.',
      'Back up the storage bucket separately; media_asset keys identify the files.',
      'Administrative accounts, sessions, contact messages, analytics and error events are excluded.',
    ],
  };
}
