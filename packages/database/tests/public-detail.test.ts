import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  getPublicArticleBySlug,
  getPublicPublicationBySlug,
  getPublicResearchProjectBySlug,
  listPublicResearchAreas,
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

describe('research detail (§9)', () => {
  it('returns the project with only its public publications and projects', async () => {
    const researchId = await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ slug: 'graph-retrieval' }),
    );
    const publicPublication = await insertRow(pool, 'publication', fixtures.publication());
    const privatePublication = await insertRow(
      pool,
      'publication',
      fixtures.publication({ visibility: 'PRIVATE' }),
    );
    const publicProject = await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'public-project' }),
    );
    const privateProject = await insertRow(
      pool,
      'project',
      fixtures.project({ slug: 'private-project', visibility: 'PRIVATE' }),
    );

    await insertRow(pool, 'publication_research', {
      publication_id: publicPublication,
      research_project_id: researchId,
    });
    await insertRow(pool, 'publication_research', {
      publication_id: privatePublication,
      research_project_id: researchId,
    });
    await insertRow(pool, 'project_research', {
      project_id: publicProject,
      research_project_id: researchId,
    });
    await insertRow(pool, 'project_research', {
      project_id: privateProject,
      research_project_id: researchId,
    });

    const detail = await getPublicResearchProjectBySlug(pool, 'graph-retrieval');

    expect(detail).not.toBeNull();
    expect(detail?.publications.map((entry) => entry.id)).toEqual([publicPublication]);
    expect(detail?.projects.map((entry) => entry.id)).toEqual([publicProject]);
  });

  it('never returns an unpublished or private research project', async () => {
    await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ slug: 'private-research', visibility: 'PRIVATE' }),
    );
    await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ slug: 'draft-research', publish_state: 'DRAFT' }),
    );
    await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({
        slug: 'future-research',
        publish_state: 'SCHEDULED',
        scheduled_for: new Date('2999-01-01T00:00:00Z'),
      }),
    );

    expect(await getPublicResearchProjectBySlug(pool, 'private-research')).toBeNull();
    expect(await getPublicResearchProjectBySlug(pool, 'draft-research')).toBeNull();
    expect(await getPublicResearchProjectBySlug(pool, 'future-research')).toBeNull();
  });
});

describe('publication detail (§9, §26)', () => {
  it('returns a public, published publication by slug', async () => {
    await insertRow(
      pool,
      'publication',
      fixtures.publication({ slug: 'graph-paper', title: 'Graph paper' }),
    );

    const detail = await getPublicPublicationBySlug(pool, 'graph-paper');

    expect(detail).toMatchObject({ slug: 'graph-paper', title: 'Graph paper' });
  });

  it('never returns a private, draft or future publication', async () => {
    await insertRow(
      pool,
      'publication',
      fixtures.publication({ slug: 'private-paper', visibility: 'PRIVATE' }),
    );
    await insertRow(
      pool,
      'publication',
      fixtures.publication({ slug: 'draft-paper', publish_state: 'DRAFT' }),
    );
    await insertRow(
      pool,
      'publication',
      fixtures.publication({
        slug: 'future-paper',
        publish_state: 'SCHEDULED',
        scheduled_for: new Date('2999-01-01T00:00:00Z'),
      }),
    );

    expect(await getPublicPublicationBySlug(pool, 'private-paper')).toBeNull();
    expect(await getPublicPublicationBySlug(pool, 'draft-paper')).toBeNull();
    expect(await getPublicPublicationBySlug(pool, 'future-paper')).toBeNull();
  });
});

describe('research interests (§9)', () => {
  it('lists only public areas in display order', async () => {
    await insertRow(pool, 'research_area', {
      name: 'Graphs',
      slug: 'graphs',
      display_order: 2,
      visibility: 'PUBLIC',
    });
    await insertRow(pool, 'research_area', {
      name: 'Retrieval',
      slug: 'retrieval',
      display_order: 1,
      visibility: 'PUBLIC',
    });
    await insertRow(pool, 'research_area', {
      name: 'Hidden',
      slug: 'hidden',
      display_order: 0,
      visibility: 'PRIVATE',
    });

    const areas = await listPublicResearchAreas(pool);

    expect(areas.map((area) => area.name)).toEqual(['Retrieval', 'Graphs']);
  });
});

describe('article reading (§13, §17)', () => {
  it('returns a published article with its body', async () => {
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Why retrieval matters',
        slug: 'why-retrieval-matters',
        content_md: '## Body\n\nText',
        visibility: 'PUBLIC',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-02-01T00:00:00Z'),
      }),
    );

    const article = await getPublicArticleBySlug(pool, 'why-retrieval-matters');

    expect(article?.title).toBe('Why retrieval matters');
    expect(article?.contentMd).toContain('## Body');
  });

  it('never returns a draft, a private article or one scheduled for the future', async () => {
    await insertRow(
      pool,
      'article',
      fixtures.article({
        slug: 'draft-article',
        visibility: 'PUBLIC',
        publish_state: 'DRAFT',
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        slug: 'private-article',
        visibility: 'PRIVATE',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-01-01T00:00:00Z'),
      }),
    );
    await insertRow(
      pool,
      'article',
      fixtures.article({
        slug: 'future-article',
        visibility: 'PUBLIC',
        publish_state: 'PUBLISHED',
        published_at: new Date('2999-01-01T00:00:00Z'),
      }),
    );

    expect(await getPublicArticleBySlug(pool, 'draft-article')).toBeNull();
    expect(await getPublicArticleBySlug(pool, 'private-article')).toBeNull();
    expect(await getPublicArticleBySlug(pool, 'future-article')).toBeNull();
    expect(await getPublicArticleBySlug(pool, 'missing-article')).toBeNull();
  });
});
