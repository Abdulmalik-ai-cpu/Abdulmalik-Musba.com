#!/usr/bin/env node
import { getServerEnv } from '@portfolio/config';
import {
  getDefaultPool,
  getIntegration,
  listDueWebhookDeliveries,
  markWebhookDelivered,
  markWebhookFailed,
  publishDueContent,
  withTransaction,
} from '@portfolio/database';
import { createHttpWebhookAdapter } from '@portfolio/integrations';

/**
 * The cron-safe job entry point (§68). Scheduled publication is idempotent; failed webhook
 * deliveries are retried with the existing signed adapter. A platform scheduler can run this
 * every few minutes without blocking a page request.
 */
const env = getServerEnv();
if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const db = getDefaultPool();
const promoted = await withTransaction(db, (tx) => publishDueContent(tx));

const webhookResult = { delivered: 0, failed: 0 };
const integration = await getIntegration(db, 'WEBHOOK');
if (integration?.isEnabled) {
  const adapter = createHttpWebhookAdapter({ secret: env.CONTACT_WEBHOOK_SECRET });
  if (adapter.isConfigured()) {
    const due = await listDueWebhookDeliveries(db, 20);
    for (const item of due) {
      const result = await adapter.send({
        event: item.event,
        endpoint: item.endpoint,
        payload: item.payload,
      });
      if (result.status === 'SENT') {
        await markWebhookDelivered(db, item.id);
        webhookResult.delivered += 1;
      } else {
        await markWebhookFailed(db, item.id, result.detail ?? 'Webhook delivery failed');
        webhookResult.failed += 1;
      }
    }
  }
}

console.log(
  `Jobs complete: ${promoted.length} scheduled record(s) published, ${webhookResult.delivered} webhook(s) delivered, ${webhookResult.failed} failed.`,
);
await db.end();
