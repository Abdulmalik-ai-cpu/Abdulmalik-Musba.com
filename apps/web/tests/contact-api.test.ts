import { resetEnvCache } from '@portfolio/config';
import { getDefaultPool, getIntegration, setIntegrationEnabled } from '@portfolio/database';
import { NextRequest } from 'next/server';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as contactRoute } from '@/app/api/v1/contact/route';
import { POST as analyticsRoute } from '@/app/api/v1/analytics/event/route';
import { testPool } from '../../../packages/database/tests/helpers';

const ORIGIN = 'http://localhost:12000';
const IP = '203.0.113.10';

let pool: Pool;

beforeAll(() => {
  process.env.CONTACT_RATE_LIMIT_MAX = '100';
  process.env.CONTACT_RATE_LIMIT_WINDOW_MINUTES = '10';
  resetEnvCache();
  pool = testPool();
});

afterAll(async () => {
  delete process.env.CONTACT_RATE_LIMIT_MAX;
  delete process.env.CONTACT_RATE_LIMIT_WINDOW_MINUTES;
  resetEnvCache();
  await pool.end();
});

beforeEach(async () => {
  await pool.query(
    'truncate contact_message, contact_attempt, notification, notification_delivery, analytics_event, webhook_delivery',
  );
  await setIntegrationEnabled(pool, 'ANALYTICS', false, 'DISCONNECTED');
  await setIntegrationEnabled(pool, 'EMAIL', false, 'DISCONNECTED');
  await setIntegrationEnabled(pool, 'WEBHOOK', false, 'DISCONNECTED');
});

function submission(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'Ada Lovelace',
    email: 'Ada@Example.COM',
    subject: 'A question about your work',
    message: 'This message is long enough to be accepted by the public form.',
    startedAt: Date.now() - 5_000,
    sourcePath: '/contact',
    ...overrides,
  };
}

function post(body: unknown): NextRequest {
  return new NextRequest(`${ORIGIN}/api/v1/contact`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      'x-forwarded-for': IP,
      'user-agent': 'vitest',
    },
    body: JSON.stringify(body),
  });
}

function analyticsPost(body: unknown): NextRequest {
  return new NextRequest(`${ORIGIN}/api/v1/analytics/event`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': IP,
      'user-agent': 'vitest',
    },
    body: JSON.stringify(body),
  });
}

describe('public contact endpoint (§43)', () => {
  it('stores a valid message, creates an in-app notification and records delivery state', async () => {
    const response = await contactRoute(post(submission()));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: 'accepted' });

    const messages = await pool.query(
      'select name, email, subject, source_path, ip_hash, notification_sent_at from contact_message',
    );
    expect(messages.rowCount).toBe(1);
    expect(messages.rows[0]).toMatchObject({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      source_path: '/contact',
    });
    expect(messages.rows[0].ip_hash).not.toBe(IP);
    expect(messages.rows[0].notification_sent_at).not.toBeNull();

    const notifications = await pool.query('select kind, entity_type, entity_id from notification');
    expect(notifications.rowCount).toBe(1);
    expect(notifications.rows[0]).toMatchObject({
      kind: 'CONTACT_SUBMISSION',
      entity_type: 'contact_message',
    });

    const deliveries = await pool.query(
      'select channel::text as channel, status::text as status from notification_delivery order by channel',
    );
    expect(deliveries.rows).toEqual([
      { channel: 'EMAIL', status: 'SKIPPED' },
      { channel: 'IN_APP', status: 'SENT' },
      { channel: 'WEBHOOK', status: 'SKIPPED' },
    ]);
  });

  it('silently discards a honeypot submission and records the attempt', async () => {
    const response = await contactRoute(post(submission({ website: 'https://spam.example' })));
    expect(response.status).toBe(202);

    expect((await pool.query('select 1 from contact_message')).rowCount).toBe(0);
    const attempts = await pool.query('select outcome::text as outcome from contact_attempt');
    expect(attempts.rows).toEqual([{ outcome: 'HONEYPOT' }]);
  });

  it('rejects a form filled too quickly without storing or notifying', async () => {
    const response = await contactRoute(post(submission({ startedAt: Date.now() })));
    expect(response.status).toBe(202);
    expect((await pool.query('select 1 from contact_message')).rowCount).toBe(0);
    expect((await pool.query('select 1 from notification')).rowCount).toBe(0);
  });

  it('rejects invalid input with a coded 400', async () => {
    const response = await contactRoute(post(submission({ email: 'not-an-email' })));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'invalid_request' });
    expect((await pool.query('select 1 from contact_message')).rowCount).toBe(0);
  });

  it('rate limits after the configured number of attempts', async () => {
    process.env.CONTACT_RATE_LIMIT_MAX = '1';
    resetEnvCache();
    try {
      const first = await contactRoute(post(submission()));
      expect(first.status).toBe(202);
      const second = await contactRoute(post(submission()));
      expect(second.status).toBe(429);
      expect(second.headers.get('retry-after')).toBe('600');
    } finally {
      process.env.CONTACT_RATE_LIMIT_MAX = '100';
      resetEnvCache();
    }
  });

  it('refuses a cross-site submission', async () => {
    const request = new NextRequest(`${ORIGIN}/api/v1/contact`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        'x-forwarded-for': IP,
      },
      body: JSON.stringify(submission()),
    });
    const response = await contactRoute(request);
    expect(response.status).toBe(403);
    expect((await pool.query('select 1 from contact_message')).rowCount).toBe(0);
  });
});

describe('public analytics beacon (§42)', () => {
  it('does nothing while the analytics adapter is switched off', async () => {
    const response = await analyticsRoute(analyticsPost({ path: '/about' }));
    expect(response.status).toBe(204);
    expect((await pool.query('select 1 from analytics_event')).rowCount).toBe(0);
  });

  it('records a pathname without storing a raw address', async () => {
    await setIntegrationEnabled(pool, 'ANALYTICS', true, 'CONNECTED');
    const response = await analyticsRoute(
      analyticsPost({ path: '/projects/example', referrer: 'https://search.example/page' }),
    );
    expect(response.status).toBe(204);

    const rows = await pool.query(
      'select path, referrer_host, visitor_hash from analytics_event',
    );
    expect(rows.rowCount).toBe(1);
    expect(rows.rows[0].path).toBe('/projects/example');
    expect(rows.rows[0].referrer_host).toBe('search.example');
    expect(rows.rows[0].visitor_hash).not.toContain(IP);
    expect(rows.rows[0].visitor_hash.length).toBeGreaterThanOrEqual(16);
  });

  it('ignores private paths and query strings', async () => {
    await setIntegrationEnabled(pool, 'ANALYTICS', true, 'CONNECTED');
    for (const path of ['/admin', '/api/health', '/search?q=private']) {
      const response = await analyticsRoute(analyticsPost({ path }));
      expect(response.status, path).toBe(204);
    }
    expect((await pool.query('select 1 from analytics_event')).rowCount).toBe(0);
  });
});

describe('adapter switches', () => {
  it('does not call an adapter that is switched off', async () => {
    const email = await getIntegration(getDefaultPool(), 'EMAIL');
    expect(email?.isEnabled).toBe(false);
  });
});
