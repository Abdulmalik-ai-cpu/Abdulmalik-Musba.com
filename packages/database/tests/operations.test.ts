import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CONTENT_EXPORT_TABLES,
  countRecentErrorEvents,
  exportContent,
  listRecentErrorEvents,
  recordErrorEvent,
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

describe('error tracking (§46, §67)', () => {
  it('records a redacted error event and lists it', async () => {
    await recordErrorEvent(pool, {
      source: 'api',
      error: new Error('The content source is unavailable'),
      route: '/api/v1/admin/content/project',
      method: 'get',
      statusCode: 500,
      requestId: 'request-1',
    });

    const events = await listRecentErrorEvents(pool);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      source: 'api',
      route: '/api/v1/admin/content/project',
      method: 'GET',
      statusCode: 500,
      errorName: 'Error',
      message: 'The content source is unavailable',
      requestId: 'request-1',
    });
    expect(events[0]?.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(await countRecentErrorEvents(pool)).toBe(1);
  });

  it('counts only events inside the requested window', async () => {
    await recordErrorEvent(pool, { source: 'server', error: 'old failure' });
    await pool.query("update error_event set occurred_at = now() - interval '48 hours'");

    expect(await countRecentErrorEvents(pool, 24)).toBe(0);
  });
});

describe('structured content export (§69, §70)', () => {
  it('exports content tables and excludes operational or administrative data', async () => {
    await insertRow(pool, 'person', fixtures.person());
    await insertRow(pool, 'organization', fixtures.organization());

    const exported = await exportContent(pool);

    expect(exported.format).toBe('portfolio-export/v1');
    expect(exported.counts.person).toBe(1);
    expect(exported.counts.organization).toBe(1);
    expect(exported.tables.person).toHaveLength(1);
    expect(exported.schemaMigrations.length).toBeGreaterThanOrEqual(13);
    expect(exported.notes.join(' ')).toContain('not binary media');

    expect(CONTENT_EXPORT_TABLES).not.toContain('contact_message');
    expect(CONTENT_EXPORT_TABLES).not.toContain('admin_user');
    expect(CONTENT_EXPORT_TABLES).not.toContain('error_event');
    expect(exported.tables.contact_message).toBeUndefined();
  });
});
