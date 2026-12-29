import { SESSION_COOKIE_NAME, createSuperAdmin } from '@portfolio/security';
import { resetEnvCache } from '@portfolio/config';
import { listPublicProjects } from '@portfolio/database';
import { NextRequest } from 'next/server';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (load: unknown) => load,
}));
import { POST as loginRoute } from '@/app/api/v1/admin/auth/login/route';
import { GET as listRoute, POST as createRoute } from '@/app/api/v1/admin/content/[entity]/route';
import {
  DELETE as deleteRecordRoute,
  GET as getRecordRoute,
  PATCH as patchRecordRoute,
} from '@/app/api/v1/admin/content/[entity]/[id]/route';
import { POST as actionRoute } from '@/app/api/v1/admin/content/[entity]/[id]/action/route';
import { revalidateTag } from 'next/cache';
import { GET as revisionsRoute } from '@/app/api/v1/admin/content/[entity]/[id]/revisions/route';
import { testPool } from '../../../packages/database/tests/helpers';
import { authServiceOptions } from '@/lib/security/config';

const ORIGIN = 'http://localhost:12000';
const EMAIL = 'cms-admin@example.com';
const PASSWORD = 'a-long-passphrase-for-2026';

let pool: Pool;
let token: string;

beforeAll(async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'portfolio-cms-'));
  process.env.STORAGE_LOCAL_ROOT = root;
  resetEnvCache();

  pool = testPool();
  await createSuperAdmin(authServiceOptions(), { email: EMAIL, password: PASSWORD });

  const response = await loginRoute(
    new NextRequest(`${ORIGIN}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    }),
  );
  expect(response.status).toBe(200);
  token = (response.headers.getSetCookie()[0] ?? '')
    .split(`${SESSION_COOKIE_NAME}=`)[1]!
    .split(';')[0]!;
  expect(token).toBeTruthy();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  vi.clearAllMocks();
  await pool.query('truncate revision, project, article, audit_log cascade');
});

function params(entity: string, id?: string): { params: Promise<{ entity: string; id: string }> } {
  return { params: Promise.resolve({ entity, id: id ?? '' }) };
}

function jsonRequest(url: string, method: string, body: unknown, cookie?: string): NextRequest {
  return new NextRequest(`${ORIGIN}${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      ...(cookie ? { cookie: `${SESSION_COOKIE_NAME}=${cookie}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

function readRequest(url: string, cookie?: string): NextRequest {
  return new NextRequest(`${ORIGIN}${url}`, {
    headers: cookie ? { cookie: `${SESSION_COOKIE_NAME}=${cookie}` } : {},
  });
}

async function createProject(title = 'API project'): Promise<{ id: string }> {
  const response = await createRoute(
    jsonRequest(
      '/api/v1/admin/content/project',
      'POST',
      {
        values: {
          title,
          slug: `api-project-${Date.now()}`,
          visibility: 'PUBLIC',
        },
      },
      token,
    ),
    params('project'),
  );

  expect(response.status).toBe(201);
  return ((await response.json()) as { data: { id: string } }).data;
}

describe('admin content API (§12, §35)', () => {
  it('refuses to list content without a session', async () => {
    const response = await listRoute(
      readRequest('/api/v1/admin/content/project'),
      params('project'),
    );
    expect(response.status).toBe(401);
  });

  it('refuses a cross-site create even with a session', async () => {
    const request = new NextRequest(`${ORIGIN}/api/v1/admin/content/project`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.test',
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: JSON.stringify({ values: { title: 'Hostile', slug: 'hostile' } }),
    });

    const response = await createRoute(request, params('project'));
    expect([401, 403]).toContain(response.status);
  });

  it('rejects an unknown entity and an invalid payload', async () => {
    const unknown = await listRoute(
      readRequest('/api/v1/admin/content/secrets', token),
      params('secrets'),
    );
    expect(unknown.status).toBe(404);

    const invalid = await createRoute(
      jsonRequest('/api/v1/admin/content/project', 'POST', { values: { title: '' } }, token),
      params('project'),
    );
    expect(invalid.status).toBe(400);
  });

  it('creates, reads, updates and publishes a record', async () => {
    const created = await createProject();

    const read = await getRecordRoute(
      readRequest(`/api/v1/admin/content/project/${created.id}`, token),
      params('project', created.id),
    );
    expect(((await read.json()) as { data: { publishState: string } }).data.publishState).toBe(
      'DRAFT',
    );

    // A patch touches only what it names; the stored visibility must survive (§77).
    const patched = await patchRecordRoute(
      jsonRequest(
        `/api/v1/admin/content/project/${created.id}`,
        'PATCH',
        {
          values: { title: 'Renamed project' },
        },
        token,
      ),
      params('project', created.id),
    );
    expect(patched.status).toBe(200);
    const afterPatch = (await patched.json()) as { data: { title: string; visibility: string } };
    expect(afterPatch.data.title).toBe('Renamed project');
    expect(afterPatch.data.visibility).toBe('PUBLIC');

    const published = await actionRoute(
      jsonRequest(
        `/api/v1/admin/content/project/${created.id}/action`,
        'POST',
        { type: 'publish' },
        token,
      ),
      params('project', created.id),
    );
    expect(published.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith('public-content');

    const publicRows = await listPublicProjects(pool);
    expect(publicRows.map((row) => row.title)).toEqual(['Renamed project']);

    const revisions = await revisionsRoute(
      readRequest(`/api/v1/admin/content/project/${created.id}/revisions`, token),
      params('project', created.id),
    );
    const history = (await revisions.json()) as { data: { action: string }[] };
    expect(history.data.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['CREATED', 'UPDATED', 'PUBLISHED']),
    );
  });

  it('refuses to delete a published record and trashes a draft', async () => {
    const created = await createProject();

    await actionRoute(
      jsonRequest(
        `/api/v1/admin/content/project/${created.id}/action`,
        'POST',
        { type: 'publish' },
        token,
      ),
      params('project', created.id),
    );

    const refused = await deleteRecordRoute(
      new NextRequest(`${ORIGIN}/api/v1/admin/content/project/${created.id}`, {
        method: 'DELETE',
        headers: { origin: ORIGIN, cookie: `${SESSION_COOKIE_NAME}=${token}` },
      }),
      params('project', created.id),
    );
    expect(refused.status).toBe(409);

    const draft = await createProject('Disposable project');
    const deleted = await deleteRecordRoute(
      new NextRequest(`${ORIGIN}/api/v1/admin/content/project/${draft.id}`, {
        method: 'DELETE',
        headers: { origin: ORIGIN, cookie: `${SESSION_COOKIE_NAME}=${token}` },
      }),
      params('project', draft.id),
    );
    expect(deleted.status).toBe(200);

    const trash = await listRoute(
      readRequest('/api/v1/admin/content/project?deleted=true', token),
      params('project'),
    );
    expect(((await trash.json()) as { data: { id: string }[] }).data.map((row) => row.id)).toEqual([
      draft.id,
    ]);
  });
});
