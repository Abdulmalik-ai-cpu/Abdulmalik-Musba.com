import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  getPublicPublicationBySlug,
  getPublicTaxonomyTerms,
  listPublicSitemapEntries,
  searchPublicContent,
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

describe('public search (§17)', () => {
  it('returns only public, published records', async () => {
    const publicProject = await insertRow(
      pool,
      'project',
      fixtures.project({
        title: 'Widget platform',
        summary: 'A public widget platform',
        description: 'How the widget platform was built.',
        seo_title: 'Widget platform case study',
      }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Draft widget', publish_state: 'DRAFT', published_at: null }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Private widget', visibility: 'PRIVATE' }),
    );
    const publicArticle = await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'A widget article',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-02-01T00:00:00Z'),
        visibility: 'PUBLIC',
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Draft widget article',
        publish_state: 'DRAFT',
        visibility: 'PUBLIC',
      }),
    );

    const results = await searchPublicContent(pool, 'widget');

    expect(results.map((row) => row.entityId).sort()).toEqual(
      [publicProject, publicArticle].sort(),
    );
    expect(results.every((row) => !row.title.includes('Draft'))).toBe(true);
    expect(results.every((row) => !row.title.includes('Private'))).toBe(true);
    expect(results.find((row) => row.entityId === publicProject)?.url).toMatch(
      /^\/projects\/test-project-/,
    );
    expect(results.find((row) => row.entityId === publicArticle)?.url).toMatch(
      /^\/writing\/test-article-/,
    );
  });

  it('respects the enabled-section filter and keeps pages without a section', async () => {
    await insertRow(pool, 'project', fixtures.project({ title: 'Filtered widget' }));
    const article = await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Filtered widget writing',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-02-01T00:00:00Z'),
        visibility: 'PUBLIC',
      }),
    );
    const page = await insertRow(
      pool,
      'page',
      {
        kind: 'CUSTOM',
        title: 'Filtered widget page',
        slug: 'filtered-widget-page',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-02-01T00:00:00Z'),
      },
    );

    const results = await searchPublicContent(pool, 'filtered', { sections: ['ARTICLES'] });

    expect(results.map((row) => row.entityId).sort()).toEqual([article, page].sort());
  });

  it('returns no rows for an empty query instead of the whole site', async () => {
    await insertRow(pool, 'project', fixtures.project({ title: 'Anything' }));
    expect(await searchPublicContent(pool, '   ')).toEqual([]);
  });

  it('treats LIKE wildcards as literal characters', async () => {
    await insertRow(pool, 'project', fixtures.project({ title: 'Anything at all' }));
    expect(await searchPublicContent(pool, '%')).toEqual([]);
    expect(await searchPublicContent(pool, '_')).toEqual([]);
  });
});

describe('taxonomy (§18)', () => {
  it('returns only public terms assigned to the record', async () => {
    const project = await insertRow(pool, 'project', fixtures.project());
    const publicTerm = await insertRow(
      pool,
      'taxonomy_term',
      fixtures.taxonomyTerm({ name: 'Public topic', slug: 'public-topic' }),
    );
    const privateTerm = await insertRow(
      pool,
      'taxonomy_term',
      fixtures.taxonomyTerm({
        name: 'Private topic',
        slug: 'private-topic',
        visibility: 'PRIVATE',
      }),
    );

    await insertRow(pool, 'content_taxonomy', {
      entity_type: 'project',
      entity_id: project,
      term_id: publicTerm,
    });
    await insertRow(pool, 'content_taxonomy', {
      entity_type: 'project',
      entity_id: project,
      term_id: privateTerm,
    });

    const terms = await getPublicTaxonomyTerms(pool, 'project', project);

    expect(terms.map((term) => term.name)).toEqual(['Public topic']);
    expect(terms[0]?.vocabulary).toBe('TAG');
  });
});

describe('sitemap source (§26, §50)', () => {
  it('lists published public detail pages and excludes drafts, private rows and the homepage', async () => {
    await insertRow(pool, 'project', fixtures.project({ slug: 'sitemap-project' }));
    await insertRow(
      pool,
      'project',
      fixtures.project({ publish_state: 'DRAFT', published_at: null }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ visibility: 'PRIVATE', slug: 'private-project' }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'noindex-project', robots_policy: 'NOINDEX' }),
    );
    await insertRow(pool, 'page', {
      kind: 'ABOUT',
      title: 'About',
      slug: 'about',
      publish_state: 'PUBLISHED',
      published_at: new Date('2024-02-01T00:00:00Z'),
    });
    await insertRow(pool, 'page', {
      kind: 'HOME',
      title: 'Home',
      slug: 'home',
      publish_state: 'PUBLISHED',
      published_at: new Date('2024-02-01T00:00:00Z'),
    });
    await insertRow(pool, 'page', {
      kind: 'CUSTOM',
      title: 'Hidden page',
      slug: 'hidden-page',
      publish_state: 'PUBLISHED',
      published_at: new Date('2024-02-01T00:00:00Z'),
      robots_policy: 'NOINDEX',
    });

    const entries = await listPublicSitemapEntries(pool);
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain('/projects/sitemap-project');
    expect(urls).toContain('/about');
    expect(urls).not.toContain('/');
    expect(urls.some((url) => url.includes('private-project'))).toBe(false);
    expect(urls.some((url) => url.includes('noindex-project'))).toBe(false);
    expect(urls).not.toContain('/pages/hidden-page');
    expect(urls.filter((url) => url.startsWith('/projects/'))).toHaveLength(1);
    expect(
      entries.find((entry) => entry.url === '/about')?.entityType,
    ).toBe('page');
  });
});

describe('publication detail (§26, §50)', () => {
  it('returns the publication with only its public related research and projects', async () => {
    const publication = await insertRow(
      pool,
      'publication',
      fixtures.publication({ title: 'Widget paper', abstract: 'Widget abstract' }),
    );
    const publicResearch = await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ title: 'Public research' }),
    );
    await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ title: 'Private research', visibility: 'PRIVATE' }),
    );
    const publicProject = await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Public project' }),
    );

    await insertRow(pool, 'publication_research', {
      publication_id: publication,
      research_project_id: publicResearch,
    });
    await insertRow(pool, 'project_publication', {
      project_id: publicProject,
      publication_id: publication,
    });

    const detail = await getPublicPublicationBySlug(
      pool,
      (await pool.query<{ slug: string }>('select slug from publication where id = $1', [
        publication,
      ])).rows[0]!.slug,
    );

    expect(detail?.title).toBe('Widget paper');
    expect(detail?.research.map((row) => row.title)).toEqual(['Public research']);
    expect(detail?.projects.map((row) => row.title)).toEqual(['Public project']);
  });

  it('does not expose a publication whose visibility or publishing gate fails', async () => {
    const publication = await insertRow(
      pool,
      'publication',
      fixtures.publication({ visibility: 'PRIVATE' }),
    );
    const slug = (
      await pool.query<{ slug: string }>('select slug from publication where id = $1', [publication])
    ).rows[0]!.slug;

    expect(await getPublicPublicationBySlug(pool, slug)).toBeNull();
  });
});
