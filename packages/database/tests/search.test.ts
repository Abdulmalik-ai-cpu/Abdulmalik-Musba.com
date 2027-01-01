import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { searchPublicContent } from '../src/repositories';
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
  it('finds a published project by a word in its description', async () => {
    await insertRow(
      pool,
      'project',
      fixtures.project({
        title: 'Vector Store Evaluation',
        slug: 'vector-store-evaluation',
        description: 'Benchmarking approximate nearest neighbour indexes.',
      }),
    );

    const hits = await searchPublicContent(pool, { query: 'neighbour' });

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ entityType: 'PROJECT', slug: 'vector-store-evaluation' });
    expect(hits[0]?.title).toBe('Vector Store Evaluation');
  });

  it('never returns drafts, private records or future-scheduled records', async () => {
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Hidden Draft', publish_state: 'DRAFT' }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Hidden Private', visibility: 'PRIVATE' }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({
        title: 'Hidden Scheduled',
        publish_state: 'SCHEDULED',
        scheduled_for: new Date(Date.now() + 86_400_000),
        published_at: null,
      }),
    );

    const hits = await searchPublicContent(pool, { query: 'Hidden' });

    expect(hits).toEqual([]);
  });

  it('returns a scheduled record once its moment has passed', async () => {
    await insertRow(
      pool,
      'project',
      fixtures.project({
        title: 'Released On Schedule',
        publish_state: 'SCHEDULED',
        scheduled_for: new Date(Date.now() - 60_000),
        published_at: null,
      }),
    );

    const hits = await searchPublicContent(pool, { query: 'Released' });

    expect(hits).toHaveLength(1);
    expect(hits[0]?.title).toBe('Released On Schedule');
  });

  it('covers every searchable content type and skips soft-deleted rows', async () => {
    const organizationId = await insertRow(pool, 'organization', fixtures.organization());
    await insertRow(pool, 'publication', fixtures.publication({ title: 'Retrieval Journal' }));
    await insertRow(
      pool,
      'article',
      fixtures.article({
        title: 'Retrieval Notes',
        visibility: 'PUBLIC',
        publish_state: 'PUBLISHED',
        published_at: new Date('2024-02-01T00:00:00Z'),
      }),
    );
    await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ title: 'Retrieval Study' }),
    );
    await insertRow(
      pool,
      'experience',
      fixtures.experience(organizationId, { role_title: 'Retrieval Engineer' }),
    );
    await insertRow(
      pool,
      'education',
      fixtures.education(organizationId, { degree_name: 'Retrieval Science' }),
    );
    await insertRow(pool, 'achievement', fixtures.achievement({ title: 'Retrieval Award' }));
    await insertRow(pool, 'skill', fixtures.skill({ name: 'Retrieval Tuning' }));
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Retrieval Gone', deleted_at: new Date() }),
    );

    const kinds = (await searchPublicContent(pool, { query: 'Retrieval' })).map(
      (hit) => hit.entityType,
    );

    expect(new Set(kinds)).toEqual(
      new Set([
        'PUBLICATION',
        'ARTICLE',
        'RESEARCH_PROJECT',
        'EXPERIENCE',
        'EDUCATION',
        'ACHIEVEMENT',
        'SKILL',
      ]),
    );
    expect(kinds).not.toContain('PROJECT');
  });

  it('searches the registered role title of a stint', async () => {
    const organizationId = await insertRow(pool, 'organization', fixtures.organization());
    const roleId = await insertRow(
      pool,
      'role',
      fixtures.role({ title: 'Principal Retrieval Architect' }),
    );
    await insertRow(
      pool,
      'experience',
      fixtures.experience(organizationId, { role_title: null, role_id: roleId }),
    );

    const hits = await searchPublicContent(pool, { query: 'Architect' });

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      entityType: 'EXPERIENCE',
      title: 'Principal Retrieval Architect',
    });
  });

  it('ranks a title match above a body-only match', async () => {
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Body Only', description: 'Discussion of embeddings.' }),
    );
    await insertRow(
      pool,
      'project',
      fixtures.project({ title: 'Embeddings Handbook', description: 'Unrelated.' }),
    );

    const hits = await searchPublicContent(pool, { query: 'embeddings' });

    expect(hits[0]?.title).toBe('Embeddings Handbook');
  });

  it('still matches a title when the query has no lexemes the parser accepts', async () => {
    await insertRow(pool, 'project', fixtures.project({ title: 'C++ Tooling' }));

    const hits = await searchPublicContent(pool, { query: 'C++' });

    expect(hits.map((hit) => hit.title)).toEqual(['C++ Tooling']);
  });

  it('narrows results to a taxonomy term and reports the term names on each hit', async () => {
    const term = await insertRow(pool, 'taxonomy_term', {
      kind: 'TECHNOLOGY',
      name: 'Knowledge Graph',
      slug: 'knowledge-graph',
    });
    const tagged = await insertRow(pool, 'project', fixtures.project({ title: 'Graph Search' }));
    await insertRow(pool, 'project', fixtures.project({ title: 'Graph Rendering' }));
    await insertRow(pool, 'project_taxonomy', { project_id: tagged, term_id: term });

    const all = await searchPublicContent(pool, { query: 'Graph' });
    const filtered = await searchPublicContent(pool, {
      query: 'Graph',
      termSlug: 'knowledge-graph',
    });

    expect(all).toHaveLength(2);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.terms).toEqual(['Knowledge Graph']);
  });

  it('returns nothing for an empty query and respects the limit', async () => {
    for (const title of ['Alpha One', 'Alpha Two', 'Alpha Three']) {
      await insertRow(pool, 'project', fixtures.project({ title }));
    }

    expect(await searchPublicContent(pool, { query: '   ' })).toEqual([]);
    expect(await searchPublicContent(pool, { query: 'Alpha', limit: 2 })).toHaveLength(2);
  });
});
