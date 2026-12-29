import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { testDatabaseUrl } from '../../../tests/test-database';
import { createPool } from '../src/client';
import type { SqlExecutor } from '../src/sql';

export function testPool(): Pool {
  return createPool(testDatabaseUrl());
}

const tables = [
  'error_event',
  'webhook_delivery',
  'notification_delivery',
  'notification',
  'contact_attempt',
  'contact_message',
  'analytics_event',
  'seo_record',
  'redirect',
  'taxonomy_term',
  'revision',
  'page_section',
  'page',
  'navigation_item',
  'audit_log',
  'admin_login_attempt',
  'admin_login_challenge',
  'admin_recovery_token',
  'admin_session',
  'admin_user',
  'private_personal_data',
  'media_link',
  'external_link',
  'page_taxonomy',
  'project_taxonomy',
  'publication_taxonomy',
  'article_taxonomy',
  'research_project_taxonomy',
  'experience_taxonomy',
  'education_taxonomy',
  'achievement_taxonomy',
  'skill_taxonomy',
  'achievement_project',
  'publication_research',
  'project_skill',
  'experience_project',
  'project_publication',
  'project_research',
  'research_project_area',
  'timeline_entry',
  'article',
  'achievement',
  'skill',
  'publication',
  'project',
  'research_project',
  'role',
  'experience',
  'education',
  'skill_category',
  'research_area',
  'external_profile',
  'person_language',
  'person_biography',
  'person',
  'document',
  'media_asset',
  'organization',
];

export async function truncateAll(db: SqlExecutor): Promise<void> {
  await db.query(`truncate table ${tables.join(', ')} restart identity cascade`);
}

export async function insertRow(
  db: SqlExecutor,
  table: string,
  values: Record<string, unknown>,
): Promise<string> {
  const columns = Object.keys(values);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const result = await db.query(
    `insert into ${table} (${columns.join(', ')}) values (${placeholders.join(', ')}) returning *`,
    Object.values(values),
  );

  const row = result.rows[0];
  if (!row) throw new Error(`Insert into ${table} returned no row`);

  // Join tables have composite keys and no id column; their inserts return ''.
  return typeof row.id === 'string' ? row.id : '';
}

const suffix = (): string => randomUUID().slice(0, 8);

/** Test fixtures only. Production data is never seeded with invented content (§80, §81). */
export const fixtures = {
  organization: (overrides: Record<string, unknown> = {}) => ({
    name: `Test Organization ${suffix()}`,
    slug: `test-organization-${suffix()}`,
    kind: 'UNIVERSITY',
    ...overrides,
  }),

  person: (overrides: Record<string, unknown> = {}) => ({
    full_name: 'Test Owner',
    ...overrides,
  }),

  education: (institutionId: string, overrides: Record<string, unknown> = {}) => ({
    institution_id: institutionId,
    degree_name: 'BSc Testing',
    start_date: '2018-09-01',
    end_date: '2021-06-30',
    is_current: false,
    status: 'COMPLETED',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  role: (overrides: Record<string, unknown> = {}) => ({
    title: `Test Role ${suffix()}`,
    start_date: '2021-07-01',
    end_date: '2023-01-31',
    is_current: false,
    status: 'COMPLETED',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  experience: (organizationId: string, overrides: Record<string, unknown> = {}) => ({
    organization_id: organizationId,
    role_title: 'Test Engineer',
    start_date: '2021-07-01',
    end_date: '2023-01-31',
    is_current: false,
    status: 'COMPLETED',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  researchProject: (overrides: Record<string, unknown> = {}) => ({
    title: 'Test Research',
    slug: `test-research-${suffix()}`,
    start_date: '2022-01-01',
    is_current: true,
    status: 'ONGOING',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  project: (overrides: Record<string, unknown> = {}) => ({
    title: 'Test Project',
    slug: `test-project-${suffix()}`,
    start_date: '2023-02-01',
    end_date: '2023-12-31',
    is_current: false,
    status: 'COMPLETED',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  publication: (overrides: Record<string, unknown> = {}) => ({
    title: 'Test Publication',
    slug: `test-publication-${suffix()}`,
    publication_type: 'JOURNAL_ARTICLE',
    start_date: '2023-05-01',
    is_current: false,
    status: 'COMPLETED',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  skill: (overrides: Record<string, unknown> = {}) => ({
    name: `Test Skill ${suffix()}`,
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  achievement: (overrides: Record<string, unknown> = {}) => ({
    title: 'Test Achievement',
    kind: 'AWARD',
    start_date: '2023-11-01',
    is_current: false,
    status: 'COMPLETED',
    visibility: 'PUBLIC',
    publish_state: 'PUBLISHED',
    published_at: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }),

  article: (overrides: Record<string, unknown> = {}) => ({
    title: 'Test Article',
    slug: `test-article-${suffix()}`,
    content_md: 'Body',
    publish_state: 'DRAFT',
    ...overrides,
  }),

  mediaAsset: (overrides: Record<string, unknown> = {}) => ({
    storage_bucket: 'media',
    storage_path: `test/${suffix()}.png`,
    file_name: 'test.png',
    mime_type: 'image/png',
    byte_size: 2048,
    media_kind: 'IMAGE',
    visibility: 'PUBLIC',
    ...overrides,
  }),
};
