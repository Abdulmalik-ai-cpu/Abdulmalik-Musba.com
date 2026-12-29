import {
  achievementKindValues,
  navigationMenuValues,
  pageKindValues,
  pageSectionKindValues,
  publishStateValues,
  revisionActionValues,
  robotsPolicyValues,
  siteSectionValues,
  biographyKindValues,
  documentKindValues,
  documentVisibilityValues,
  educationLevelValues,
  employmentTypeValues,
  externalLinkKindValues,
  externalProfileKindValues,
  languageProficiencyValues,
  mediaKindValues,
  mediaRoleValues,
  organizationKindValues,
  publicationTypeValues,
  recordStatusValues,
  skillProficiencyValues,
  taxonomyVocabularyValues,
  visibilityValues,
} from '@portfolio/domain';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getAppliedMigrations, loadMigrations, migrate } from '../src/migrations';
import { testPool } from './helpers';

const TIME_AWARE_TABLES = [
  'education',
  'experience',
  'research_project',
  'role',
  'project',
  'publication',
  'skill',
  'achievement',
  'article',
  'timeline_entry',
] as const;

/** The §7 contract every time-aware entity must carry. */
const PUBLISH_COLUMNS = ['publish_state', 'scheduled_for', 'published_at'] as const;

const TIME_AWARE_COLUMNS = [
  'start_date',
  'end_date',
  'is_current',
  'status',
  'display_order',
  'visibility',
  'is_featured',
  'evidence_url',
] as const;

const ENUM_CONTRACT: Record<string, readonly string[]> = {
  visibility: visibilityValues,
  document_visibility: documentVisibilityValues,
  record_status: recordStatusValues,
  publish_state: publishStateValues,
  revision_action: revisionActionValues,
  page_kind: pageKindValues,
  page_section_kind: pageSectionKindValues,
  navigation_menu: navigationMenuValues,
  site_section: siteSectionValues,
  robots_policy: robotsPolicyValues,
  biography_kind: biographyKindValues,
  language_proficiency: languageProficiencyValues,
  organization_kind: organizationKindValues,
  education_level: educationLevelValues,
  employment_type: employmentTypeValues,
  publication_type: publicationTypeValues,
  skill_proficiency: skillProficiencyValues,
  achievement_kind: achievementKindValues,
  external_profile_kind: externalProfileKindValues,
  external_link_kind: externalLinkKindValues,
  media_kind: mediaKindValues,
  media_role: mediaRoleValues,
  document_kind: documentKindValues,
  taxonomy_vocabulary: taxonomyVocabularyValues,
};

let pool: Pool;

beforeAll(() => {
  pool = testPool();
});

afterAll(async () => {
  await pool.end();
});

describe('migration state', () => {
  it('has applied every migration in the repository', async () => {
    const applied = await getAppliedMigrations(pool);
    const available = await loadMigrations();

    expect(available.length).toBeGreaterThanOrEqual(7);
    expect([...applied.keys()].sort()).toEqual(
      available.map((migration) => migration.version).sort(),
    );
  });

  it('is idempotent: re-running applies nothing new', async () => {
    const result = await migrate(pool);
    expect(result.applied).toEqual([]);
    expect(result.alreadyApplied.length).toBeGreaterThanOrEqual(7);
  });
});

describe('time-aware contract (§7)', () => {
  it.each(TIME_AWARE_TABLES)(
    '%s carries every §7 field plus audit and soft-delete columns',
    async (table) => {
      const result = await pool.query<{ column_name: string }>(
        `select column_name
         from information_schema.columns
        where table_schema = 'public' and table_name = $1`,
        [table],
      );

      const columns = result.rows.map((row) => row.column_name);

      // Articles carry the publishing lifecycle instead of the record lifecycle, so `status`
      // (record_status) does not apply to them; `publish_state` does.
      const timeAwareColumns = TIME_AWARE_COLUMNS.filter(
        (column) => !(table === 'article' && column === 'status'),
      );

      for (const required of [
        ...timeAwareColumns,
        ...PUBLISH_COLUMNS,
        'created_at',
        'updated_at',
        'deleted_at',
      ]) {
        expect(columns, `${table} is missing ${required}`).toContain(required);
      }
    },
  );

  it('defines a period validity check on every time-aware table', async () => {
    const result = await pool.query<{ table_name: string; constraint_name: string }>(
      `select table_name, constraint_name
         from information_schema.table_constraints
        where table_schema = 'public' and constraint_type = 'CHECK'`,
    );

    for (const table of TIME_AWARE_TABLES) {
      const checks = result.rows
        .filter((row) => row.table_name === table)
        .map((row) => row.constraint_name);

      expect(checks, `${table} has no period check`).toContain(`${table}_period_valid`);
      expect(checks, `${table} has no current-state check`).toContain(`${table}_current_open`);
      expect(checks, `${table} has no schedule check`).toContain(`${table}_schedule_requires_time`);
      expect(checks, `${table} has no publish check`).toContain(`${table}_published_requires_time`);
    }
  });
});

describe('value domains (§103, §104)', () => {
  it('keeps every TypeScript value domain in sync with its PostgreSQL enum', async () => {
    const result = await pool.query<{ typname: string; enumlabel: string }>(
      `select t.typname, e.enumlabel
         from pg_type t
         join pg_enum e on e.enumtypid = t.oid
        order by t.typname, e.enumsortorder`,
    );

    const byType = new Map<string, string[]>();
    for (const row of result.rows) {
      const labels = byType.get(row.typname) ?? [];
      labels.push(row.enumlabel);
      byType.set(row.typname, labels);
    }

    for (const [typeName, expected] of Object.entries(ENUM_CONTRACT)) {
      expect(byType.get(typeName), `enum ${typeName}`).toEqual([...expected]);
    }
  });
});

describe('relationship graph (§19)', () => {
  it('creates a foreign key for every edge of the graph', async () => {
    const result = await pool.query<{ table_name: string; column_name: string }>(
      `select tc.table_name, kcu.column_name
         from information_schema.table_constraints tc
         join information_schema.key_column_usage kcu
           on kcu.constraint_name = tc.constraint_name
          and kcu.table_schema = tc.table_schema
        where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`,
    );

    const edges = new Set(result.rows.map((row) => `${row.table_name}.${row.column_name}`));

    for (const edge of [
      'project_research.project_id',
      'project_research.research_project_id',
      'project_publication.project_id',
      'project_publication.publication_id',
      'experience_project.experience_id',
      'experience_project.project_id',
      'project_skill.project_id',
      'project_skill.skill_id',
      'publication_research.publication_id',
      'publication_research.research_project_id',
      'achievement_project.achievement_id',
      'achievement_project.project_id',
    ]) {
      expect(edges, `missing FK ${edge}`).toContain(edge);
    }
  });
});

describe('search, SEO and permanent links (§17, §18, §26, §50, §51)', () => {
  it('exposes the search view and the redirect register', async () => {
    const result = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
        where table_schema = 'public' and table_name in
          ('public_search_document', 'taxonomy_term', 'content_taxonomy', 'redirect')`,
    );
    const names = result.rows.map((row) => row.table_name).sort();

    expect(names).toEqual(['content_taxonomy', 'public_search_document', 'redirect', 'taxonomy_term']);
  });

  it('gives every publishable table its SEO override columns', async () => {
    const result = await pool.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
        where table_schema = 'public'
          and column_name in ('seo_title', 'seo_description', 'robots_policy')`,
    );
    const byTable = new Map<string, string[]>();
    for (const row of result.rows) {
      byTable.set(row.table_name, [...(byTable.get(row.table_name) ?? []), row.column_name]);
    }

    for (const table of [
      'project',
      'publication',
      'article',
      'research_project',
      'experience',
      'education',
      'achievement',
      'skill',
      'page',
    ]) {
      expect(byTable.get(table), table).toEqual(
        expect.arrayContaining(['seo_title', 'seo_description', 'robots_policy']),
      );
    }
  });

});

describe('identity source of truth (§8)', () => {
  it('enforces a single identity row', async () => {
    const result = await pool.query<{ indexdef: string }>(
      `select indexdef from pg_indexes where tablename = 'person' and schemaname = 'public'`,
    );

    expect(result.rows.some((row) => row.indexdef.includes('UNIQUE'))).toBe(true);
  });
});
