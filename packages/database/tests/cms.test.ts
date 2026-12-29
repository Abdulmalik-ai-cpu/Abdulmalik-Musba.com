import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ContentError,
  applyPublishAction,
  contentStateCounts,
  createContent,
  deleteContent,
  duplicateContent,
  getContent,
  getRevision,
  listContent,
  listRevisions,
  publishDueContent,
  reorderContent,
  restoreContent,
  restoreRevision,
  updateContent,
  type ContentActor,
} from '../src/admin';
import { listPublishedArticles, listPublicProjects } from '../src/repositories/content';
import { listRedirects } from '../src/repositories/redirects';
import { fixtures, insertRow, testPool, truncateAll } from './helpers';

let pool: Pool;

/** The audit table references admin_user, so tests act as a named operator without a user row. */
const actor: ContentActor = { userId: null, email: 'owner@example.test' };

beforeAll(() => {
  pool = testPool();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
});

async function createProject(overrides: Record<string, unknown> = {}) {
  return createContent(
    pool,
    'project',
    {
      title: 'Service test project',
      slug: `service-test-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      visibility: 'PUBLIC',
      ...overrides,
    },
    actor,
    { summary: 'Created by the test suite' },
  );
}

describe('content service: lifecycle (§12, §13)', () => {
  it('creates a draft that is not public until it is published', async () => {
    const project = await createProject();
    expect(project.publishState).toBe('DRAFT');

    expect((await listPublicProjects(pool)).length).toBe(0);

    await applyPublishAction(pool, 'project', String(project.id), { action: 'publish' }, actor);

    const published = await listPublicProjects(pool);
    expect(published.map((row) => row.title)).toEqual(['Service test project']);
  });

  it('refuses to publish private content', async () => {
    const project = await createProject({ visibility: 'PRIVATE' });

    await expect(
      applyPublishAction(pool, 'project', String(project.id), { action: 'publish' }, actor),
    ).rejects.toBeInstanceOf(ContentError);
  });

  it('schedules content into the future and only exposes it once due', async () => {
    const project = await createProject();
    const later = new Date(Date.now() + 86_400_000).toISOString();

    const scheduled = await applyPublishAction(
      pool,
      'project',
      String(project.id),
      { action: 'schedule', scheduledFor: later },
      actor,
    );
    expect(scheduled.publishState).toBe('SCHEDULED');
    expect((await listPublicProjects(pool)).length).toBe(0);

    // The public gate reads the clock, so a moment in the past makes the record visible.
    await pool.query(
      "update project set scheduled_for = now() - interval '1 minute' where id = $1",
      [project.id],
    );

    expect((await listPublicProjects(pool)).map((row) => row.title)).toEqual([
      'Service test project',
    ]);
  });

  it('promotes due scheduled records and records the change as a revision', async () => {
    const project = await createProject();
    await applyPublishAction(
      pool,
      'project',
      String(project.id),
      { action: 'schedule', scheduledFor: new Date(Date.now() + 3_600_000).toISOString() },
      actor,
    );
    await pool.query(
      "update project set scheduled_for = now() - interval '1 minute' where id = $1",
      [project.id],
    );

    const promoted = await publishDueContent(pool);
    expect(promoted.length).toBe(1);

    const revisions = await listRevisions(pool, 'project', String(project.id));
    expect(revisions.map((revision) => revision.action)).toContain('AUTO_PUBLISHED');
  });

  it('unpublishes and archives without deleting', async () => {
    const project = await createProject();
    await applyPublishAction(pool, 'project', String(project.id), { action: 'publish' }, actor);

    await applyPublishAction(pool, 'project', String(project.id), { action: 'unpublish' }, actor);
    expect((await getContent(pool, 'project', String(project.id))).publishState).toBe(
      'UNPUBLISHED',
    );
    expect((await listPublicProjects(pool)).length).toBe(0);

    await applyPublishAction(pool, 'project', String(project.id), { action: 'archive' }, actor);
    const archived = await getContent(pool, 'project', String(project.id));
    expect(archived.publishState).toBe('ARCHIVED');
    expect(archived.deletedAt).toBeNull();

    const restored = await applyPublishAction(
      pool,
      'project',
      String(project.id),
      { action: 'restore' },
      actor,
    );
    expect(restored.publishState).toBe('DRAFT');
  });

  it('refuses to delete published content, then soft-deletes a draft and restores it', async () => {
    const project = await createProject();
    await applyPublishAction(pool, 'project', String(project.id), { action: 'publish' }, actor);

    await expect(deleteContent(pool, 'project', String(project.id), actor)).rejects.toThrow(
      /unpublish or archive/i,
    );

    await applyPublishAction(pool, 'project', String(project.id), { action: 'archive' }, actor);
    await deleteContent(pool, 'project', String(project.id), actor);

    const trashed = await listContent(pool, 'project', { includeDeleted: true });
    expect(trashed.rows[0]?.deletedAt).toBeTruthy();

    await restoreContent(pool, 'project', String(project.id), actor);
    const restored = await listContent(pool, 'project');
    expect(restored.total).toBe(1);
  });
});

describe('content service: revisions (§14)', () => {
  it('keeps every version and can roll back to one', async () => {
    const project = await createProject();
    await updateContent(pool, 'project', String(project.id), { title: 'Second title' }, actor, {
      summary: 'Rename',
    });

    const revisions = await listRevisions(pool, 'project', String(project.id));
    expect(revisions.length).toBe(2);
    expect(revisions[0]?.version).toBe(2);

    const first = await getRevision(pool, 'project', String(project.id), 1);
    expect((first.snapshot as { title: string }).title).toBe('Service test project');

    await restoreRevision(pool, 'project', String(project.id), 1, actor);
    expect((await getContent(pool, 'project', String(project.id))).title).toBe(
      'Service test project',
    );

    // The rollback itself is a version, so nothing is lost.
    expect((await listRevisions(pool, 'project', String(project.id))).length).toBe(3);
  });

  it('rejects a version that does not exist', async () => {
    const project = await createProject();
    await expect(restoreRevision(pool, 'project', String(project.id), 42, actor)).rejects.toThrow(
      /version/i,
    );
  });
});

describe('content service: duplication and order', () => {
  it('duplicates a record as a draft with its own slug', async () => {
    const project = await createProject({ title: 'Original' });
    const copy = await duplicateContent(pool, 'project', String(project.id), actor);

    expect(copy.id).not.toBe(project.id);
    expect(copy.publishState).toBe('DRAFT');
    expect(String(copy.title)).toContain('Original');
    expect(String(copy.slug)).not.toBe(project.slug);
  });

  it('writes the whole order when a list is reordered', async () => {
    const first = await createProject({ title: 'First', displayOrder: 0 });
    const second = await createProject({ title: 'Second', displayOrder: 10 });

    await reorderContent(pool, 'project', [String(second.id), String(first.id)], actor);

    const rows = await listContent(pool, 'project', { sort: 'display_order', direction: 'asc' });
    expect(rows.rows.map((row) => row.title)).toEqual(['Second', 'First']);
  });

  it('counts records per state for the dashboard', async () => {
    const project = await createProject();
    await applyPublishAction(pool, 'project', String(project.id), { action: 'publish' }, actor);

    const counts = await contentStateCounts(pool);
    expect(counts.project?.PUBLISHED).toBe(1);
  });
});

describe('content service: articles need content (§13)', () => {
  it('refuses to publish an article without a body', async () => {
    const article = await createContent(
      pool,
      'article',
      { title: 'Empty article', slug: `empty-${Date.now()}`, visibility: 'PUBLIC' },
      actor,
    );

    await expect(
      applyPublishAction(pool, 'article', String(article.id), { action: 'publish' }, actor),
    ).rejects.toThrow(/content/i);
  });

  it('publishes an article with a body and lists it publicly', async () => {
    const article = await createContent(
      pool,
      'article',
      {
        title: 'Real article',
        slug: `real-${Date.now()}`,
        contentMd: 'Words',
        visibility: 'PUBLIC',
      },
      actor,
    );

    await applyPublishAction(pool, 'article', String(article.id), { action: 'publish' }, actor);

    expect((await listPublishedArticles(pool)).map((row) => row.title)).toEqual(['Real article']);
  });
});

describe('pages publish without an audience column (§108)', () => {
  it('publishes a page that has no visibility column', async () => {
    const page = await createContent(
      pool,
      'page',
      { kind: 'HOME', title: 'Home', slug: 'home' },
      actor,
    );

    const published = await applyPublishAction(
      pool,
      'page',
      String(page.id),
      { action: 'publish' },
      actor,
    );
    expect(published.publishState).toBe('PUBLISHED');
  });
});

describe('page sections live under a page (§108)', () => {
  it('refuses a section without a parent and accepts one with a page', async () => {
    await expect(
      createContent(pool, 'page_section', { kind: 'HERO', heading: 'Orphan' }, actor),
    ).rejects.toThrow(/parent/i);

    const pageId = await insertRow(pool, 'page', {
      kind: 'HOME',
      title: 'Home',
      slug: 'home',
      publish_state: 'DRAFT',
    });

    const section = await createContent(
      pool,
      'page_section',
      { kind: 'HERO', heading: 'Welcome', displayOrder: 10 },
      actor,
      { parentId: pageId },
    );

    expect(section.pageId).toBe(pageId);

    const sections = await listContent(pool, 'page_section', { parentId: pageId });
    expect(sections.rows.map((row) => row.heading)).toEqual(['Welcome']);
  });
});

describe('SEO, taxonomy and permanent links in the CMS (§18, §26, §51)', () => {
  it('saves per-record SEO values and taxonomy assignments through the shared register', async () => {
    const term = await insertRow(
      pool,
      'taxonomy_term',
      fixtures.taxonomyTerm({ name: 'Accessible design', slug: 'accessible-design' }),
    );

    const project = await createProject({
      seoTitle: 'A search title',
      seoDescription: 'A search description',
      robotsPolicy: 'NOINDEX',
      taxonomyTermIds: [term],
    });

    expect(project.seoTitle).toBe('A search title');
    expect(project.seoDescription).toBe('A search description');
    expect(project.robotsPolicy).toBe('NOINDEX');
    expect(project.taxonomyTermIds).toEqual([term]);

    const copy = await duplicateContent(pool, 'project', String(project.id), actor);
    expect(copy.taxonomyTermIds).toEqual([term]);
  });

  it('records a 301 when a slug changes and keeps both old addresses in the history', async () => {
    const project = await createProject({ slug: 'first-address' });

    await updateContent(pool, 'project', String(project.id), { slug: 'second-address' }, actor);
    await updateContent(pool, 'project', String(project.id), { slug: 'third-address' }, actor);

    const redirects = await listRedirects(pool);
    const created = redirects
      .filter((redirect) => redirect.fromPath.startsWith('/projects/'))
      .map((redirect) => ({
        from: redirect.fromPath,
        to: redirect.toPath,
        status: redirect.statusCode,
        active: redirect.isActive,
      }));

    expect(created).toEqual(
      expect.arrayContaining([
        {
          from: '/projects/first-address',
          to: '/projects/second-address',
          status: 301,
          active: true,
        },
        {
          from: '/projects/second-address',
          to: '/projects/third-address',
          status: 301,
          active: true,
        },
      ]),
    );
  });

  it('does not create a redirect for a reserved page address', async () => {
    const page = await createContent(
      pool,
      'page',
      { kind: 'HOME', title: 'Home', slug: 'home' },
      actor,
    );
    await updateContent(pool, 'page', String(page.id), { slug: 'home-renamed' }, actor);

    const redirects = await listRedirects(pool);
    expect(redirects.some((redirect) => redirect.fromPath === '/pages/home')).toBe(false);
  });
});
