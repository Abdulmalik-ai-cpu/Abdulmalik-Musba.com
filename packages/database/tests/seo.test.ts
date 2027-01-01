import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { updateContent } from '../src/admin';
import {
  getSeoRecord,
  listContentSitemapRows,
  listRedirects,
  resolveRedirect,
} from '../src/repositories';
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

const actor = { userId: null, email: 'owner@example.com' };

describe('redirect ledger (§51)', () => {
  it('resolves an active redirect and counts the hit', async () => {
    await insertRow(pool, 'redirect', {
      from_path: '/old-url',
      to_path: '/projects/new-url',
      reason: 'manual',
    });

    expect(await resolveRedirect(pool, '/old-url')).toEqual({
      toPath: '/projects/new-url',
      kind: 'PERMANENT',
    });

    const after = await listRedirects(pool);
    const row = after.find((item) => item.fromPath === '/old-url');
    expect(row?.hitCount).toBe(1);
    expect(row?.lastHitAt).not.toBeNull();
  });

  it('ignores inactive and unknown paths', async () => {
    await insertRow(pool, 'redirect', {
      from_path: '/disabled',
      to_path: '/writing',
      is_active: false,
    });

    expect(await resolveRedirect(pool, '/disabled')).toBeNull();
    expect(await resolveRedirect(pool, '/never-existed')).toBeNull();
  });

  it('writes a permanent redirect when a published slug changes', async () => {
    const projectId = await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Renamed Project', slug: 'original-slug' }),
    );

    await updateContent(pool, 'project', projectId, { slug: 'renamed-slug' }, actor);

    expect(await resolveRedirect(pool, '/projects/original-slug')).toEqual({
      toPath: '/projects/renamed-slug',
      kind: 'PERMANENT',
    });
  });

  it('writes a permanent redirect when a publication slug changes', async () => {
    const publicationId = await insertRow(
      pool,
      'publication',
      fixtures.publication({ slug: 'old-paper' }),
    );

    await updateContent(pool, 'publication', publicationId, { slug: 'new-paper' }, actor);

    expect(await resolveRedirect(pool, '/publications/old-paper')).toEqual({
      toPath: '/publications/new-paper',
      kind: 'PERMANENT',
    });
  });

  it('does not write a redirect when the slug is unchanged', async () => {
    const projectId = await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Stable', slug: 'stable-slug' }),
    );

    await updateContent(
      pool,
      'project',
      projectId,
      { slug: 'stable-slug', title: 'Stable' },
      actor,
    );

    const redirects = (await listRedirects(pool)).filter((row) =>
      row.fromPath.startsWith('/projects/'),
    );
    expect(redirects).toEqual([]);
  });

  it('keeps the current path live when a slug moves back to an earlier name', async () => {
    const projectId = await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Returning', slug: 'first-name' }),
    );

    await updateContent(pool, 'project', projectId, { slug: 'second-name' }, actor);
    await updateContent(pool, 'project', projectId, { slug: 'first-name' }, actor);

    expect(await resolveRedirect(pool, '/projects/first-name')).toBeNull();
    expect(await resolveRedirect(pool, '/projects/second-name')).toEqual({
      toPath: '/projects/first-name',
      kind: 'PERMANENT',
    });
  });

  it('replaces the destination when the same path moves twice', async () => {
    const projectId = await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Moving', slug: 'first-slug' }),
    );

    await updateContent(pool, 'project', projectId, { slug: 'second-slug' }, actor);
    await pool.query("update project set slug = 'second-slug' where id = $1", [projectId]);
    await updateContent(pool, 'project', projectId, { slug: 'third-slug' }, actor);

    const rows = (await listRedirects(pool)).filter((row) => row.fromPath.startsWith('/projects/'));
    const paths = rows.map((row) => row.fromPath).sort();
    expect(paths).toEqual(['/projects/first-slug', '/projects/second-slug']);
    expect(await resolveRedirect(pool, '/projects/second-slug')).toMatchObject({
      toPath: '/projects/third-slug',
    });
  });
});

describe('SEO records (§26, §89)', () => {
  it('returns an override when one exists and null when the page owns its defaults', async () => {
    expect(await getSeoRecord(pool, '/about')).toBeNull();

    await insertRow(pool, 'seo_record', {
      path: '/about',
      title: 'About Abdulmalik Musba',
      description: 'Background, focus and current work.',
      robots_policy: 'NOINDEX',
    });

    expect(await getSeoRecord(pool, '/about')).toMatchObject({
      title: 'About Abdulmalik Musba',
      robotsPolicy: 'NOINDEX',
    });
  });

  it('allows one record per path', async () => {
    await insertRow(pool, 'seo_record', { path: '/contact', title: 'Contact' });

    await expect(
      insertRow(pool, 'seo_record', { path: '/contact', title: 'Duplicate' }),
    ).rejects.toThrow();
  });
});

describe('sitemap rows (§26)', () => {
  it('lists only public, published detail URLs', async () => {
    await insertRow(pool, 'project', fixtures.project({ slug: 'public-project' }));
    await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'private-project', visibility: 'PRIVATE' }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'draft-project', publish_state: 'DRAFT' }),
    );
    await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ slug: 'public-research' }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        slug: 'public-article',
        visibility: 'PUBLIC',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-03-01T00:00:00Z'),
      }),
    );
    await insertRow(pool, 'publication', fixtures.publication({ slug: 'public-paper' }));
    await insertRow(
      pool,
      'publication',
      fixtures.publication({ slug: 'private-paper', visibility: 'PRIVATE' }),
    );

    const paths = (await listContentSitemapRows(pool)).map((row) => row.path);

    expect(paths).toContain('/projects/public-project');
    expect(paths).toContain('/research/public-research');
    expect(paths).toContain('/writing/public-article');
    expect(paths).toContain('/publications/public-paper');
    expect(paths).not.toContain('/projects/private-project');
    expect(paths).not.toContain('/projects/draft-project');
    expect(paths).not.toContain('/publications/private-paper');
  });

  it('omits managed pages that are only the home or about page', async () => {
    await insertRow(pool, 'page', {
      slug: 'home',
      title: 'Home',
      kind: 'HOME',
      publish_state: 'PUBLISHED',
      published_at: new Date('2024-01-01T00:00:00Z'),
    });
    await insertRow(pool, 'page', {
      slug: 'colophon',
      title: 'Colophon',
      kind: 'CUSTOM',
      publish_state: 'PUBLISHED',
      published_at: new Date('2024-01-01T00:00:00Z'),
    });

    const paths = (await listContentSitemapRows(pool)).map((row) => row.path);

    expect(paths).toEqual(['/pages/colophon']);
  });
});
