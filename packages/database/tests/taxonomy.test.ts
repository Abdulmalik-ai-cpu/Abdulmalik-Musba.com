import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContent, updateContent } from '../src/admin';
import {
  listPublicTerms,
  listTermsBySlug,
  listTermsForEntities,
  listTermsForEntity,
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

describe('taxonomy register (§18)', () => {
  it('keeps one vocabulary but separate namespaces per kind', async () => {
    const topic = await insertRow(pool, 'taxonomy_term', {
      kind: 'TOPIC',
      name: 'Retrieval',
      slug: 'retrieval',
    });
    const technology = await insertRow(pool, 'taxonomy_term', {
      kind: 'TECHNOLOGY',
      name: 'Retrieval',
      slug: 'retrieval',
    });

    expect(topic).not.toBe(technology);

    const terms = await listPublicTerms(pool, { kind: 'TECHNOLOGY' });
    expect(terms).toHaveLength(1);
    expect(terms[0]).toMatchObject({ name: 'Retrieval', kind: 'TECHNOLOGY' });

    const both = await listTermsBySlug(pool, 'retrieval');
    expect(both.map((term) => term.kind)).toEqual(['TOPIC', 'TECHNOLOGY']);
  });

  it('rejects a duplicate slug inside one kind', async () => {
    await insertRow(pool, 'taxonomy_term', { kind: 'TAG', name: 'Graph', slug: 'graph' });

    await expect(
      insertRow(pool, 'taxonomy_term', { kind: 'TAG', name: 'Graphs', slug: 'graph' }),
    ).rejects.toThrow();
  });

  it('assigns terms to a project through the CMS and reads them back per entity', async () => {
    const first = await insertRow(pool, 'taxonomy_term', {
      kind: 'TECHNOLOGY',
      name: 'PostgreSQL',
      slug: 'postgresql',
    });
    const second = await insertRow(pool, 'taxonomy_term', {
      kind: 'TOPIC',
      name: 'Search',
      slug: 'search',
    });
    const projectId = await insertRow(pool, 'project', fixtures.project({ title: 'Index Work' }));

    await updateContent(pool, 'project', projectId, { taxonomyTermIds: [first, second] }, actor);

    const terms = await listTermsForEntity(pool, 'PROJECT', projectId);
    expect(terms.map((term) => term.name)).toEqual(['Search', 'PostgreSQL']);

    await updateContent(pool, 'project', projectId, { taxonomyTermIds: [second] }, actor);
    expect((await listTermsForEntity(pool, 'PROJECT', projectId)).map((t) => t.slug)).toEqual([
      'search',
    ]);
  });

  it('groups terms for a whole listing page in one call', async () => {
    const term = await insertRow(pool, 'taxonomy_term', {
      kind: 'TAG',
      name: 'Shared',
      slug: 'shared',
    });
    const first = await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ title: 'One' }),
    );
    const second = await insertRow(
      pool,
      'research_project',
      fixtures.researchProject({ title: 'Two' }),
    );
    await insertRow(pool, 'research_project_taxonomy', {
      research_project_id: first,
      term_id: term,
    });

    const grouped = await listTermsForEntities(pool, 'RESEARCH_PROJECT', [first, second]);

    expect(grouped.get(first)?.map((item) => item.slug)).toEqual(['shared']);
    expect(grouped.has(second)).toBe(false);
  });

  it('drops assignments when the term is deleted, keeping the record', async () => {
    const term = await insertRow(pool, 'taxonomy_term', {
      kind: 'TAG',
      name: 'Temp',
      slug: 'temp',
    });
    const projectId = await insertRow(pool, 'project', fixtures.project({ title: 'Kept' }));
    await insertRow(pool, 'project_taxonomy', { project_id: projectId, term_id: term });

    await pool.query('delete from taxonomy_term where id = $1', [term]);

    expect(await listTermsForEntity(pool, 'PROJECT', projectId)).toEqual([]);
    expect((await pool.query('select 1 from project where id = $1', [projectId])).rowCount).toBe(1);
  });

  it('creates a term through the CMS with defaults from the validation schema', async () => {
    const created = await createContent(
      pool,
      'taxonomy_term',
      {
        kind: 'CATEGORY',
        name: 'Engineering Notes',
        slug: 'engineering-notes',
        displayOrder: 0,
        isFeatured: false,
        description: null,
        parentId: null,
      },
      actor,
    );

    expect(created).toMatchObject({ kind: 'CATEGORY', slug: 'engineering-notes' });
  });
});
