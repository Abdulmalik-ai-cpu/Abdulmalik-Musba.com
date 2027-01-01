import type { Pool } from 'pg';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { insertRow, testPool, truncateAll } from '../../../packages/database/tests/helpers';
import { middleware } from '@/middleware';
import { GET as catchAll } from '@/app/(public)/[...path]/route';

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

describe('Group E acceptance: permanent URLs', () => {
  it('answers a changed detail URL with a real 301 before the page route runs', async () => {
    await insertRow(pool, 'redirect', {
      from_path: '/projects/old-name',
      to_path: '/projects/new-name',
      kind: 'PERMANENT',
      reason: 'Slug changed',
    });

    const response = await middleware(new NextRequest('http://localhost:12000/projects/old-name'));

    expect(response?.status).toBe(301);
    expect(response?.headers.get('location')).toBe('http://localhost:12000/projects/new-name');
  });

  it('answers a moved section URL through the catch-all with a 301', async () => {
    await insertRow(pool, 'redirect', {
      from_path: '/articles',
      to_path: '/writing',
      kind: 'PERMANENT',
      reason: 'Section 50 example URL',
    });

    const response = await catchAll(new NextRequest('http://localhost:12000/articles'), {
      params: Promise.resolve({ path: ['articles'] }),
    });

    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('http://localhost:12000/writing');
  });

  it('marks search and admin responses noindex at the header as well as in metadata', async () => {
    for (const path of ['/search', '/admin/login', '/admin/preview/project/123']) {
      const response = await middleware(new NextRequest(`http://localhost:12000${path}`));
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }
  });

  it('keeps a temporary move temporary', async () => {
    await insertRow(pool, 'redirect', {
      from_path: '/projects/temporary',
      to_path: '/projects/current',
      kind: 'TEMPORARY',
    });

    const response = await middleware(new NextRequest('http://localhost:12000/projects/temporary'));

    expect(response?.status).toBe(302);
  });
});
