import { listAuditEntries } from '@portfolio/database';
import { resetEnvCache } from '@portfolio/config';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SESSION_COOKIE_NAME, createSuperAdmin } from '@portfolio/security';
import { NextRequest } from 'next/server';
import type { NextResponse } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as adminSession } from '@/app/api/v1/admin/session/route';
import { POST as loginRoute } from '@/app/api/v1/admin/auth/login/route';
import { POST as logoutRoute } from '@/app/api/v1/admin/auth/logout/route';
import { POST as uploadRoute } from '@/app/api/v1/admin/media/uploads/route';
import {
  GET as privateDataGet,
  PUT as privateDataPut,
} from '@/app/api/v1/admin/private-data/route';
import { testPool } from '../../../packages/database/tests/helpers';
import { authServiceOptions } from '@/lib/security/config';
import type { Pool } from 'pg';

const ORIGIN = 'http://localhost:12000';
const EMAIL = 'admin@example.com';
const PASSWORD = 'a-long-passphrase-for-2026';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

let pool: Pool;
let storageRoot: string;

beforeAll(async () => {
  // The storage port writes real bytes; tests never touch the working directory (§15).
  storageRoot = mkdtempSync(path.join(tmpdir(), 'portfolio-media-'));
  process.env.STORAGE_LOCAL_ROOT = storageRoot;
  resetEnvCache();
  pool = testPool();
  await createSuperAdmin(authServiceOptions(), { email: EMAIL, password: PASSWORD });
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('truncate admin_session, admin_login_attempt, admin_login_challenge, audit_log');
});

function loginRequest(body: unknown, origin = ORIGIN): NextRequest {
  return new NextRequest(`${ORIGIN}/api/v1/admin/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(body),
  });
}

function withCookie(
  url: string,
  token: string,
  init: { method?: string; origin?: string } = {},
): NextRequest {
  return new NextRequest(`${ORIGIN}${url}`, {
    method: init.method ?? 'GET',
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${token}`,
      origin: init.origin ?? ORIGIN,
    },
  });
}

function asNext(response: Response): NextResponse {
  // Route handlers declare `Response`; the cookie helpers live on `NextResponse`.
  return response as NextResponse;
}

async function signIn(): Promise<string> {
  const response = asNext(await loginRoute(loginRequest({ email: EMAIL, password: PASSWORD })));
  expect(response.status).toBe(200);
  const token = response.cookies.get(SESSION_COOKIE_NAME)?.value;
  expect(token).toBeTruthy();
  return token!;
}

describe('admin login route', () => {
  it('refuses a request that did not come from this site', async () => {
    const response = await loginRoute(
      loginRequest({ email: EMAIL, password: PASSWORD }, 'https://evil.example'),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: 'csrf_rejected' });
  });

  it('rejects a bad password without revealing why', async () => {
    const response = await loginRoute(
      loginRequest({ email: EMAIL, password: 'wrong-passphrase-1234' }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'invalid_credentials' });
  });

  it('rejects a malformed payload before touching the database', async () => {
    const response = await loginRoute(loginRequest({ email: '', password: '' }));
    expect(response.status).toBe(400);
  });

  it('sets a hardened session cookie on success and hides the token from the body', async () => {
    const response = asNext(await loginRoute(loginRequest({ email: EMAIL, password: PASSWORD })));
    const cookie = response.cookies.get(SESSION_COOKIE_NAME);

    expect(response.status).toBe(200);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('strict');
    expect(cookie?.path).toBe('/');

    const body = (await response.json()) as Record<string, unknown>;
    expect(body.status).toBe('authenticated');
    expect(JSON.stringify(body)).not.toContain(cookie?.value ?? '\u0000');
  });

  it('rate limits repeated failures', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await loginRoute(loginRequest({ email: EMAIL, password: 'wrong-passphrase-1234' }));
    }
    const blocked = await loginRoute(loginRequest({ email: EMAIL, password: PASSWORD }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
  });
});

describe('admin session route', () => {
  it('answers 401 without a session', async () => {
    const response = await adminSession(new NextRequest(`${ORIGIN}/api/v1/admin/session`));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'authentication_required' });
  });

  it('answers 401 with a forged cookie', async () => {
    const response = await adminSession(withCookie('/api/v1/admin/session', 'forged-token'));
    expect(response.status).toBe(401);
  });

  it('returns the principal and permissions for a real session', async () => {
    const token = await signIn();
    const response = await adminSession(withCookie('/api/v1/admin/session', token));

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      user: { email: string; role: string };
      permissions: string[];
    };
    expect(body.user.email).toBe(EMAIL);
    expect(body.user.role).toBe('SUPER_ADMIN');
    expect(body.permissions).toContain('security.manage');
  });

  it('rejects the session again after logout', async () => {
    const token = await signIn();
    const logout = await logoutRoute(
      withCookie('/api/v1/admin/auth/logout', token, { method: 'POST' }),
    );
    expect(logout.status).toBe(200);

    const afterwards = await adminSession(withCookie('/api/v1/admin/session', token));
    expect(afterwards.status).toBe(401);
  });
});

describe('upload intake', () => {
  function uploadRequest(token: string, file: File, kind = 'IMAGE'): NextRequest {
    const form = new FormData();
    form.set('file', file);
    form.set('kind', kind);
    return new NextRequest(`${ORIGIN}/api/v1/admin/media/uploads`, {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}`, origin: ORIGIN },
      body: form,
    });
  }

  it('refuses an anonymous upload', async () => {
    const form = new FormData();
    form.set('file', new File([PNG], 'portrait.png', { type: 'image/png' }));
    const response = await uploadRoute(
      new NextRequest(`${ORIGIN}/api/v1/admin/media/uploads`, {
        method: 'POST',
        headers: { origin: ORIGIN },
        body: form,
      }),
    );
    expect(response.status).toBe(401);
  });

  it('rejects a file whose bytes contradict its declared type and audits the rejection', async () => {
    const token = await signIn();
    const response = await uploadRoute(
      uploadRequest(
        token,
        new File([new Uint8Array([1, 2, 3, 4])], 'portrait.png', { type: 'image/png' }),
      ),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: 'unsafe_upload',
      code: 'content_mismatch',
    });

    const entries = await listAuditEntries(pool, { limit: 5 });
    expect(entries[0]?.action).toBe('MEDIA_UPLOAD_REJECTED');
  });

  it('rejects an executable disguised as an image', async () => {
    const token = await signIn();
    const response = await uploadRoute(
      uploadRequest(
        token,
        new File([new Uint8Array([0x4d, 0x5a, 0x90])], 'setup.png', { type: 'image/png' }),
      ),
    );
    expect(response.status).toBe(400);
  });

  it('stores a real image and records it in the library', async () => {
    const token = await signIn();
    const response = await uploadRoute(
      uploadRequest(token, new File([PNG], 'portrait.png', { type: 'image/png' })),
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as { data: { id: string; mimeType: string } };
    expect(payload.data.mimeType).toBe('image/png');

    const asset = await pool.query(
      'select storage_bucket, storage_path from media_asset where id = $1',
      [payload.data.id],
    );
    const stored = asset.rows[0] as { storage_bucket: string; storage_path: string };
    // The stored path is generated, so it reveals nothing about the original name.
    expect(stored.storage_path).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(existsSync(path.join(storageRoot, stored.storage_bucket, stored.storage_path))).toBe(
      true,
    );

    const entries = await listAuditEntries(pool, { limit: 5 });
    expect(entries[0]?.action).toBe('MEDIA_UPLOADED');
  });
});

describe('private personal data', () => {
  const PRIVATE = {
    legalName: 'Private Legal Name',
    dateOfBirth: '1990-04-12',
    phone: '+000000000',
    postalAddress: 'Somewhere',
    emergencyContact: 'Someone',
    notes: 'Never public',
  };

  function putRequest(token: string, body: unknown, origin = ORIGIN): NextRequest {
    return new NextRequest(`${ORIGIN}/api/v1/admin/private-data`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin,
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: JSON.stringify(body),
    });
  }

  it('refuses anonymous reads and writes', async () => {
    const read = await privateDataGet(new NextRequest(`${ORIGIN}/api/v1/admin/private-data`));
    expect(read.status).toBe(401);

    const write = await privateDataPut(
      new NextRequest(`${ORIGIN}/api/v1/admin/private-data`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify(PRIVATE),
      }),
    );
    expect(write.status).toBe(401);
  });

  it('refuses a cross-site write', async () => {
    const token = await signIn();
    const response = await privateDataPut(putRequest(token, PRIVATE, 'https://evil.example'));
    expect(response.status).toBe(403);
  });

  it('stores the record, audits it and keeps it out of the public identity response', async () => {
    const token = await signIn();
    const write = await privateDataPut(putRequest(token, PRIVATE));
    expect(write.status).toBe(200);

    const read = await privateDataGet(withCookie('/api/v1/admin/private-data', token));
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ data: { legalName: PRIVATE.legalName } });

    const entries = await listAuditEntries(pool, { limit: 5 });
    expect(entries[0]?.action).toBe('PRIVATE_DATA_UPDATED');
    expect(JSON.stringify(entries[0]?.metadata)).not.toContain(PRIVATE.legalName);

    const states = await pool.query<{
      previous_state: Record<string, boolean>;
      resulting_state: Record<string, boolean>;
    }>('select previous_state, resulting_state from audit_log order by created_at desc limit 1');
    expect(states.rows[0]?.previous_state).toMatchObject({ legalName: false, notes: false });
    expect(states.rows[0]?.resulting_state).toMatchObject({ legalName: true, notes: true });
    expect(JSON.stringify(states.rows[0])).not.toContain(PRIVATE.legalName);

    const { GET: publicIdentity } = await import('@/app/api/v1/identity/route');
    const identity = await publicIdentity();
    const body = await identity.text();
    expect(body).not.toContain(PRIVATE.legalName);
    expect(body).not.toContain(PRIVATE.phone);
    expect(body).not.toContain(PRIVATE.emergencyContact);
  });

  it('records what changed between two edits without recording the content', async () => {
    const token = await signIn();
    expect((await privateDataPut(putRequest(token, PRIVATE))).status).toBe(200);
    expect((await privateDataPut(putRequest(token, { ...PRIVATE, phone: null }))).status).toBe(200);

    const states = await pool.query<{
      previous_state: Record<string, boolean>;
      resulting_state: Record<string, boolean>;
    }>('select previous_state, resulting_state from audit_log order by created_at desc limit 1');

    expect(states.rows[0]?.previous_state).toMatchObject({ phone: true });
    expect(states.rows[0]?.resulting_state).toMatchObject({ phone: false });
    expect(JSON.stringify(states.rows[0])).not.toContain(PRIVATE.phone);
  });

  it('rejects an impossible date of birth', async () => {
    const token = await signIn();
    const response = await privateDataPut(
      putRequest(token, { ...PRIVATE, dateOfBirth: '12/04/1990' }),
    );
    expect(response.status).toBe(400);
  });
});
