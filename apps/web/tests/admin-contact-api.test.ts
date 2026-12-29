import { resetEnvCache } from '@portfolio/config';
import { createContactMessage, listAuditEntries } from '@portfolio/database';
import { SESSION_COOKIE_NAME, createSuperAdmin } from '@portfolio/security';
import { NextRequest } from 'next/server';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as loginRoute } from '@/app/api/v1/admin/auth/login/route';
import { GET as contactList } from '@/app/api/v1/admin/contact/route';
import { PATCH as contactDetail } from '@/app/api/v1/admin/contact/[id]/route';
import { GET as integrationsList } from '@/app/api/v1/admin/integrations/route';
import { PATCH as integrationToggle } from '@/app/api/v1/admin/integrations/[kind]/route';
import { POST as webhookRetry } from '@/app/api/v1/admin/integrations/webhook/retry/route';
import { GET as analyticsSummary } from '@/app/api/v1/admin/analytics/route';
import { testPool } from '../../../packages/database/tests/helpers';
import { authServiceOptions } from '@/lib/security/config';

const ORIGIN = 'http://localhost:12000';
const EMAIL = 'f-admin@example.com';
const PASSWORD = 'a-long-passphrase-for-2026';

let pool: Pool;
let token: string;

beforeAll(async () => {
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
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query(
    'truncate contact_message, contact_attempt, notification, notification_delivery, audit_log',
  );
  await pool.query("update integration set is_enabled = false, status = 'DISCONNECTED'");
});

function request(url: string, method = 'GET', body?: unknown, cookie = true): NextRequest {
  return new NextRequest(`${ORIGIN}${url}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      origin: ORIGIN,
      ...(cookie ? { cookie: `${SESSION_COOKIE_NAME}=${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

describe('contact inbox API (§43)', () => {
  it('requires an authenticated administrator', async () => {
    const response = await contactList(request('/api/v1/admin/contact', 'GET', undefined, false));
    expect(response.status).toBe(401);
  });

  it('lists messages and records a status change in the audit log', async () => {
    const message = await createContactMessage(pool, {
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      subject: 'A question',
      message: 'This message is long enough to be stored and listed.',
    });

    const list = await contactList(request('/api/v1/admin/contact'));
    expect(list.status).toBe(200);
    const payload = (await list.json()) as { data: { rows: { id: string }[]; total: number } };
    expect(payload.data.total).toBe(1);
    expect(payload.data.rows[0]?.id).toBe(message.id);

    const updated = await contactDetail(
      request(`/api/v1/admin/contact/${message.id}`, 'PATCH', { status: 'READ' }),
      params({ id: message.id }),
    );
    expect(updated.status).toBe(200);
    expect(((await updated.json()) as { data: { status: string } }).data.status).toBe('READ');

    const audit = await listAuditEntries(pool, { limit: 10 });
    expect(audit.some((entry) => entry.action === 'CONTACT_STATUS_CHANGED')).toBe(true);
  });

  it('rejects a state change from another origin', async () => {
    const message = await createContactMessage(pool, {
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      subject: 'A question',
      message: 'This message is long enough to be stored and listed.',
    });
    const crossSite = new NextRequest(`${ORIGIN}/api/v1/admin/contact/${message.id}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: JSON.stringify({ status: 'READ' }),
    });
    const response = await contactDetail(crossSite, params({ id: message.id }));
    expect(response.status).toBe(403);
  });
});

describe('integration and analytics API (§30, §42)', () => {
  it('reports a missing provider configuration instead of pretending to send', async () => {
    const list = await integrationsList(request('/api/v1/admin/integrations'));
    expect(list.status).toBe(200);
    const payload = (await list.json()) as { data: { kind: string }[] };
    expect(payload.data.map((row) => row.kind)).toEqual(['ANALYTICS', 'EMAIL', 'WEBHOOK']);

    const response = await integrationToggle(
      request('/api/v1/admin/integrations/EMAIL', 'PATCH', { isEnabled: true }),
      params({ kind: 'EMAIL' }),
    );
    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: { status: string } }).data.status).toBe(
      'MISCONFIGURED',
    );
  });

  it('does not deliver queued webhooks while the adapter is off', async () => {
    const response = await webhookRetry(
      request('/api/v1/admin/integrations/webhook/retry', 'POST'),
    );
    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: unknown }).data).toEqual({
      delivered: 0,
      failed: 0,
    });
  });

  it('returns no analytics numbers while the adapter is off', async () => {
    const response = await analyticsSummary(request('/api/v1/admin/analytics'));
    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: unknown }).data).toEqual({
      connected: false,
      summary: null,
    });
  });
});
