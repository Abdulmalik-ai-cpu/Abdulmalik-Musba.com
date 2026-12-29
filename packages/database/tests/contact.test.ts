import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ContactError,
  countContactMessages,
  countRecentContactAttempts,
  countUnreadNotifications,
  createContactMessage,
  createNotification,
  enqueueWebhookDelivery,
  getAnalyticsSummary,
  getContactMessage,
  getIntegration,
  listContactMessages,
  listDueWebhookDeliveries,
  listNotifications,
  markNotificationRead,
  markWebhookDelivered,
  markWebhookFailed,
  recordAnalyticsEvent,
  recordContactAttempt,
  setIntegrationEnabled,
  updateContactStatus,
} from '../src/repositories';
import { testPool, truncateAll } from './helpers';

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

const message = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  subject: 'A question',
  message: 'This message is long enough to be stored and read.',
};

describe('contact repository (§43)', () => {
  it('stores a private message and lists it by status', async () => {
    const created = await createContactMessage(pool, message);
    expect(created.status).toBe('NEW');

    const list = await listContactMessages(pool, { status: 'NEW' });
    expect(list.total).toBe(1);
    expect(list.rows[0]?.subject).toBe('A question');
    expect(list.counts.NEW).toBe(1);

    const counts = await countContactMessages(pool);
    expect(counts).toEqual({ total: 1, new: 1, unread: 1 });
  });

  it('applies the contact status transitions and timestamps', async () => {
    const created = await createContactMessage(pool, message);
    const responded = await updateContactStatus(pool, created.id, 'RESPONDED');
    expect(responded.status).toBe('RESPONDED');
    expect(responded.respondedAt).not.toBeNull();

    await expect(updateContactStatus(pool, created.id, 'NEW')).rejects.toBeInstanceOf(ContactError);
  });

  it('counts rejected attempts inside the rate-limit window', async () => {
    await recordContactAttempt(pool, { ipHash: 'hash-a', outcome: 'RATE_LIMITED' });
    await recordContactAttempt(pool, { ipHash: 'hash-a', outcome: 'ACCEPTED' });
    await recordContactAttempt(pool, { ipHash: 'hash-b', outcome: 'ACCEPTED' });

    expect(await countRecentContactAttempts(pool, 'hash-a', 10)).toBe(2);
    expect(await countRecentContactAttempts(pool, 'hash-b', 10)).toBe(1);
  });
});

describe('notification repository (§44)', () => {
  it('keeps in-app notifications durable and marks them read', async () => {
    const notification = await createNotification(pool, {
      kind: 'CONTACT_SUBMISSION',
      title: 'New contact message',
      body: 'A visitor sent a message.',
    });
    expect(await countUnreadNotifications(pool)).toBe(1);

    await markNotificationRead(pool, notification.id);
    expect(await countUnreadNotifications(pool)).toBe(0);

    const list = await listNotifications(pool);
    expect(list[0]?.isRead).toBe(true);
    expect(list[0]?.readAt).not.toBeNull();
  });
});

describe('analytics repository (§42)', () => {
  it('aggregates page views, unique visitors and contact conversions', async () => {
    await recordAnalyticsEvent(pool, {
      path: '/projects/example',
      referrerHost: 'search.example',
      visitorHash: 'a'.repeat(32),
    });
    await recordAnalyticsEvent(pool, {
      path: '/projects/example',
      referrerHost: null,
      visitorHash: 'a'.repeat(32),
    });
    await recordAnalyticsEvent(pool, {
      path: '/about',
      referrerHost: 'search.example',
      visitorHash: 'b'.repeat(32),
    });
    await createContactMessage(pool, message);

    const summary = await getAnalyticsSummary(pool, 30);
    expect(summary.pageViews).toBe(3);
    expect(summary.visitors).toBe(2);
    expect(summary.popularPages[0]).toEqual({ path: '/projects/example', views: 2 });
    expect(summary.sources).toContainEqual({ host: 'search.example', views: 2 });
    expect(summary.sources).toContainEqual({ host: 'Direct', views: 1 });
    expect(summary.contactConversions).toBe(1);
  });
});

describe('webhook queue (§56)', () => {
  it('delivers due webhooks and records failures with a backoff', async () => {
    const first = await enqueueWebhookDelivery(pool, {
      event: 'contact.submitted',
      endpoint: 'https://example.com/hook',
      payload: { id: 'one' },
    });
    const second = await enqueueWebhookDelivery(pool, {
      event: 'contact.submitted',
      endpoint: 'https://example.com/hook',
      payload: { id: 'two' },
    });

    const due = await listDueWebhookDeliveries(pool);
    expect(due.map((row) => row.id)).toContain(first.id);

    await markWebhookDelivered(pool, first.id);
    await markWebhookFailed(pool, second.id, 'Endpoint refused', 30);

    const after = await listDueWebhookDeliveries(pool);
    expect(after.map((row) => row.id)).not.toContain(first.id);
    expect(after.map((row) => row.id)).not.toContain(second.id);
  });
});

describe('integration repository (§30-§31)', () => {
  it('reads the seeded adapters and switches one on', async () => {
    const email = await getIntegration(pool, 'EMAIL');
    expect(email?.provider).toBe('resend');

    const updated = await setIntegrationEnabled(pool, 'EMAIL', true, 'MISCONFIGURED', 'No key');
    expect(updated.isEnabled).toBe(true);
    expect(updated.status).toBe('MISCONFIGURED');
    expect(updated.lastError).toBe('No key');
  });
});

describe('contact detail', () => {
  it('returns null for an unknown message', async () => {
    expect(await getContactMessage(pool, '00000000-0000-0000-0000-000000000000')).toBeNull();
  });
});
