import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fixtures, insertRow, testPool, truncateAll } from './helpers';

let pool: Pool;

beforeAll(() => {
  pool = testPool();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
});

describe('canonical identity (§8)', () => {
  it('rejects a second identity row', async () => {
    await insertRow(pool, 'person', fixtures.person());

    await expect(
      insertRow(pool, 'person', fixtures.person({ full_name: 'Second Owner' })),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it('keeps exactly one current biography per kind while preserving versions', async () => {
    const personId = await insertRow(pool, 'person', fixtures.person());

    await insertRow(pool, 'person_biography', {
      person_id: personId,
      kind: 'SHORT',
      content_md: 'First version',
      version: 1,
      is_current: true,
    });

    await expect(
      insertRow(pool, 'person_biography', {
        person_id: personId,
        kind: 'SHORT',
        content_md: 'Competing current version',
        version: 2,
        is_current: true,
      }),
    ).rejects.toThrow(/duplicate key|unique/i);

    await pool.query('update person_biography set is_current = false where person_id = $1', [
      personId,
    ]);
    await insertRow(pool, 'person_biography', {
      person_id: personId,
      kind: 'SHORT',
      content_md: 'Second version',
      version: 2,
      is_current: true,
    });

    const current = await pool.query<{ content_md: string }>(
      'select content_md from person_biography where person_id = $1 and is_current',
      [personId],
    );

    expect(current.rows).toHaveLength(1);
    expect(current.rows[0]?.content_md).toBe('Second version');
  });

  it('requires an http(s) URL for external profiles', async () => {
    const personId = await insertRow(pool, 'person', fixtures.person());

    await expect(
      insertRow(pool, 'external_profile', {
        person_id: personId,
        kind: 'ORCID',
        url: 'ftp://example.test/profile',
      }),
    ).rejects.toThrow(/external_profile_url_check|check constraint/i);

    await expect(
      insertRow(pool, 'external_profile', {
        person_id: personId,
        kind: 'ORCID',
        url: 'https://orcid.org/0000-0000-0000-0000',
      }),
    ).resolves.toBeTruthy();
  });
});

describe('time-aware invariants (§7)', () => {
  let institutionId: string;

  beforeEach(async () => {
    institutionId = await insertRow(pool, 'organization', fixtures.organization());
  });

  it('rejects an end date before the start date', async () => {
    await expect(
      insertRow(
        pool,
        'education',
        fixtures.education(institutionId, { start_date: '2023-01-01', end_date: '2020-01-01' }),
      ),
    ).rejects.toThrow(/education_period_valid/i);
  });

  it('rejects a current record that carries an end date', async () => {
    await expect(
      insertRow(
        pool,
        'education',
        fixtures.education(institutionId, {
          is_current: true,
          status: 'ONGOING',
          end_date: '2024-01-01',
        }),
      ),
    ).rejects.toThrow(/education_current_open/i);
  });

  it('rejects contradictory status and is_current', async () => {
    await expect(
      insertRow(
        pool,
        'education',
        fixtures.education(institutionId, {
          is_current: true,
          status: 'COMPLETED',
          end_date: null,
        }),
      ),
    ).rejects.toThrow(/education_status_current_consistent/i);
  });

  it('defaults new records to private and unfeatured', async () => {
    const educationId = await insertRow(pool, 'education', {
      institution_id: institutionId,
      degree_name: 'BSc Testing',
      start_date: '2018-09-01',
    });

    const result = await pool.query<{
      visibility: string;
      is_featured: boolean;
      display_order: number;
      status: string;
      is_current: boolean;
    }>(
      'select visibility, is_featured, display_order, status, is_current from education where id = $1',
      [educationId],
    );

    expect(result.rows[0]).toMatchObject({
      visibility: 'PRIVATE',
      is_featured: false,
      display_order: 0,
      status: 'ONGOING',
      is_current: true,
    });
  });

  it('refuses to delete an institution that still has education records', async () => {
    await insertRow(pool, 'education', fixtures.education(institutionId));

    await expect(
      pool.query('delete from organization where id = $1', [institutionId]),
    ).rejects.toThrow(/foreign key/i);
  });
});

describe('role register (§7, §19)', () => {
  it('applies the record-lifecycle checks to a role', async () => {
    await expect(
      insertRow(pool, 'role', fixtures.role({ start_date: '2023-01-01', end_date: '2020-01-01' })),
    ).rejects.toThrow(/role_period_valid/i);

    await expect(
      insertRow(
        pool,
        'role',
        fixtures.role({ is_current: true, end_date: '2023-01-31', status: 'ONGOING' }),
      ),
    ).rejects.toThrow(/role_current_open/i);

    await expect(
      insertRow(
        pool,
        'role',
        fixtures.role({ is_current: true, end_date: null, status: 'COMPLETED' }),
      ),
    ).rejects.toThrow(/role_status_current_consistent/i);
  });

  it('keeps one live role per title and organization, and allows a retitled replacement', async () => {
    const organizationId = await insertRow(
      pool,
      'organization',
      fixtures.organization({ kind: 'EMPLOYER' }),
    );
    const roleId = await insertRow(
      pool,
      'role',
      fixtures.role({ title: 'Lecturer', organization_id: organizationId }),
    );

    await expect(
      insertRow(
        pool,
        'role',
        fixtures.role({ title: '  lecturer ', organization_id: organizationId }),
      ),
    ).rejects.toThrow(/role_title_unique/i);

    await pool.query('update role set deleted_at = now() where id = $1', [roleId]);
    await expect(
      insertRow(
        pool,
        'role',
        fixtures.role({ title: 'Lecturer', organization_id: organizationId }),
      ),
    ).resolves.toBeTruthy();
  });

  it('gives a stint exactly one title source', async () => {
    const organizationId = await insertRow(
      pool,
      'organization',
      fixtures.organization({ kind: 'EMPLOYER' }),
    );
    const roleId = await insertRow(pool, 'role', fixtures.role());

    await expect(
      insertRow(pool, 'experience', fixtures.experience(organizationId, { role_id: roleId })),
    ).rejects.toThrow(/experience_title_source/i);

    await expect(
      insertRow(pool, 'experience', fixtures.experience(organizationId, { role_title: null })),
    ).rejects.toThrow(/experience_title_source/i);

    await expect(
      insertRow(
        pool,
        'experience',
        fixtures.experience(organizationId, { role_title: null, role_id: roleId }),
      ),
    ).resolves.toBeTruthy();
  });

  it('refuses to delete a role that still has stints', async () => {
    const organizationId = await insertRow(
      pool,
      'organization',
      fixtures.organization({ kind: 'EMPLOYER' }),
    );
    const roleId = await insertRow(pool, 'role', fixtures.role());
    await insertRow(
      pool,
      'experience',
      fixtures.experience(organizationId, { role_title: null, role_id: roleId }),
    );

    await expect(pool.query('delete from role where id = $1', [roleId])).rejects.toThrow(
      /foreign key|violates/i,
    );
  });

  it('lets a role own media and external links like any other record', async () => {
    const roleId = await insertRow(pool, 'role', fixtures.role());
    const mediaId = await insertRow(pool, 'media_asset', fixtures.mediaAsset());

    await expect(
      insertRow(pool, 'media_link', { media_asset_id: mediaId, role_id: roleId }),
    ).resolves.toBeTruthy();
    await expect(
      insertRow(pool, 'external_link', { url: 'https://example.com/role', role_id: roleId }),
    ).resolves.toBeTruthy();
    await expect(
      insertRow(pool, 'external_link', {
        url: 'https://example.com/two-owners',
        role_id: roleId,
        project_id: await insertRow(
          pool,
          'project',
          fixtures.project({ slug: 'role-link-project' }),
        ),
      }),
    ).rejects.toThrow(/external_link_single_owner/i);
  });
});

describe('unique constraints (§28)', () => {
  it('keeps project slugs unique but allows reuse after soft deletion', async () => {
    const slug = 'reusable-slug';
    const firstId = await insertRow(pool, 'project', fixtures.project({ slug }));

    await expect(insertRow(pool, 'project', fixtures.project({ slug }))).rejects.toThrow(
      /duplicate key|unique/i,
    );

    await pool.query('update project set deleted_at = now() where id = $1', [firstId]);

    await expect(insertRow(pool, 'project', fixtures.project({ slug }))).resolves.toBeTruthy();
  });

  it('treats DOIs as case-insensitive unique values', async () => {
    await insertRow(pool, 'publication', fixtures.publication({ doi: '10.1000/ABC' }));

    await expect(
      insertRow(pool, 'publication', fixtures.publication({ doi: '10.1000/abc' })),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it('keeps organization names unique among live records', async () => {
    await insertRow(
      pool,
      'organization',
      fixtures.organization({ name: 'Same Name', slug: 'same-name' }),
    );

    await expect(
      insertRow(
        pool,
        'organization',
        fixtures.organization({ name: 'same name', slug: 'same-name-2' }),
      ),
    ).rejects.toThrow(/duplicate key|unique/i);
  });
});

describe('links must belong to exactly one record (§19, §39)', () => {
  it('rejects a media link with no owner or two owners', async () => {
    const mediaId = await insertRow(pool, 'media_asset', fixtures.mediaAsset());
    const projectId = await insertRow(pool, 'project', fixtures.project());

    await expect(
      insertRow(pool, 'media_link', { media_asset_id: mediaId, role: 'GALLERY' }),
    ).rejects.toThrow(/media_link_single_owner/i);

    await expect(
      insertRow(pool, 'media_link', {
        media_asset_id: mediaId,
        project_id: projectId,
        publication_id: projectId,
      }),
    ).rejects.toThrow(/media_link_single_owner/i);
  });

  it('rejects the same media twice on one owner', async () => {
    const mediaId = await insertRow(pool, 'media_asset', fixtures.mediaAsset());
    const projectId = await insertRow(pool, 'project', fixtures.project());

    await insertRow(pool, 'media_link', { media_asset_id: mediaId, project_id: projectId });

    await expect(
      insertRow(pool, 'media_link', {
        media_asset_id: mediaId,
        project_id: projectId,
        role: 'COVER',
      }),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it('rejects an external link with two owners', async () => {
    const projectId = await insertRow(pool, 'project', fixtures.project());
    const publicationId = await insertRow(pool, 'publication', fixtures.publication());

    await expect(
      insertRow(pool, 'external_link', {
        url: 'https://example.test/thing',
        project_id: projectId,
        publication_id: publicationId,
      }),
    ).rejects.toThrow(/external_link_single_owner/i);
  });
});

describe('publishing invariants (§13)', () => {
  it('requires a publish moment for scheduled and published articles', async () => {
    await expect(
      insertRow(pool, 'article', fixtures.article({ publish_state: 'SCHEDULED' })),
    ).rejects.toThrow(/article_schedule_requires_time/i);

    await expect(
      insertRow(
        pool,
        'article',
        fixtures.article({ publish_state: 'PUBLISHED', published_at: null }),
      ),
    ).rejects.toThrow(/article_published_requires_time/i);
  });

  it('accepts a published article with a publish moment', async () => {
    await expect(
      insertRow(
        pool,
        'article',
        fixtures.article({
          publish_state: 'PUBLISHED',
          visibility: 'PUBLIC',
          published_at: new Date(),
        }),
      ),
    ).resolves.toBeTruthy();
  });
});

describe('document visibility (§16)', () => {
  it('rejects the UNLISTED state for documents', async () => {
    const mediaId = await insertRow(pool, 'media_asset', fixtures.mediaAsset());

    await expect(
      insertRow(pool, 'document', {
        title: 'CV',
        document_kind: 'CV',
        media_asset_id: mediaId,
        visibility: 'UNLISTED',
      }),
    ).rejects.toThrow(/invalid input value for enum document_visibility/i);
  });

  it('allows one document per file', async () => {
    const mediaId = await insertRow(pool, 'media_asset', fixtures.mediaAsset());

    await insertRow(pool, 'document', {
      title: 'CV',
      document_kind: 'CV',
      media_asset_id: mediaId,
    });

    await expect(
      insertRow(pool, 'document', {
        title: 'Resume',
        document_kind: 'RESUME',
        media_asset_id: mediaId,
      }),
    ).rejects.toThrow(/duplicate key|unique/i);
  });
});
