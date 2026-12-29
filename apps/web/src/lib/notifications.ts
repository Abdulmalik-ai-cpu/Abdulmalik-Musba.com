import 'server-only';

import {
  countUnreadNotifications,
  createNotification,
  enqueueWebhookDelivery,
  getIntegration,
  listDueWebhookDeliveries,
  markWebhookDelivered,
  markWebhookFailed,
  recordNotificationDelivery,
  type ContactMessage,
  type SqlExecutor,
} from '@portfolio/database';
import {
  contactNotificationRecipient,
  emailAdapter,
  webhookAdapter,
  webhookEndpoint,
} from '@/lib/integrations';

/**
 * Contact notifications (§43-§44, §56). The in-app notification is always written; email and
 * webhook are optional adapters. A failed adapter is recorded, never reported as a successful
 * notification.
 */
export async function createContactNotification(
  db: SqlExecutor,
  message: ContactMessage,
): Promise<string> {
  const notification = await createNotification(db, {
    kind: 'CONTACT_SUBMISSION',
    title: `New contact message: ${message.subject}`,
    body: `${message.name} <${message.email}>\n\n${message.message}`,
    entityType: 'contact_message',
    entityId: message.id,
    metadata: { sourcePath: message.sourcePath },
  });

  await recordNotificationDelivery(db, {
    notificationId: notification.id,
    channel: 'IN_APP',
    provider: 'in-app',
    status: 'SENT',
  });

  return notification.id;
}

export async function deliverContactNotification(
  db: SqlExecutor,
  notificationId: string,
  message: ContactMessage,
): Promise<{ email: string; webhook: string }> {
  const emailResult = await deliverEmail(db, notificationId, message);
  const webhookResult = await deliverWebhook(db, notificationId, message);
  return { email: emailResult, webhook: webhookResult };
}

export async function notifyContactSubmission(
  db: SqlExecutor,
  message: ContactMessage,
): Promise<{ notificationId: string; email: string; webhook: string }> {
  const notificationId = await createContactNotification(db, message);
  const delivered = await deliverContactNotification(db, notificationId, message);
  return { notificationId, ...delivered };
}

async function deliverEmail(
  db: SqlExecutor,
  notificationId: string,
  message: ContactMessage,
): Promise<string> {
  const integration = await getIntegration(db, 'EMAIL');
  if (!integration?.isEnabled) {
    await recordNotificationDelivery(db, {
      notificationId,
      channel: 'EMAIL',
      provider: integration?.provider ?? 'resend',
      status: 'SKIPPED',
      lastError: 'Email integration is switched off.',
    });
    return 'SKIPPED';
  }

  const adapter = emailAdapter();
  const recipient = await contactNotificationRecipient();
  if (!adapter.isConfigured() || !recipient) {
    await recordNotificationDelivery(db, {
      notificationId,
      channel: 'EMAIL',
      provider: adapter.provider,
      status: 'SKIPPED',
      lastError: 'Email recipient or provider is not configured.',
    });
    return 'SKIPPED';
  }

  const result = await adapter.send({
    to: recipient,
    subject: `New contact message: ${message.subject}`,
    replyTo: message.email,
    text: [
      'A new contact message arrived.',
      '',
      `From: ${message.name} <${message.email}>`,
      `Subject: ${message.subject}`,
      `Received: ${message.createdAt}`,
      '',
      message.message,
      '',
      'Open the Super Admin contact inbox to respond or archive it.',
    ].join('\n'),
  });

  await recordNotificationDelivery(db, {
    notificationId,
    channel: 'EMAIL',
    provider: result.provider,
    status: result.status,
    lastError: result.status === 'SENT' ? null : result.detail,
  });
  return result.status;
}

async function deliverWebhook(
  db: SqlExecutor,
  notificationId: string,
  message: ContactMessage,
): Promise<string> {
  const integration = await getIntegration(db, 'WEBHOOK');
  if (!integration?.isEnabled) {
    await recordNotificationDelivery(db, {
      notificationId,
      channel: 'WEBHOOK',
      provider: integration?.provider ?? 'http',
      status: 'SKIPPED',
      lastError: 'Webhook integration is switched off.',
    });
    return 'SKIPPED';
  }

  const endpoint = webhookEndpoint();
  const adapter = webhookAdapter();
  if (!endpoint || !adapter.isConfigured()) {
    await recordNotificationDelivery(db, {
      notificationId,
      channel: 'WEBHOOK',
      provider: adapter.provider,
      status: 'FAILED',
      lastError: 'Webhook endpoint or secret is not configured.',
    });
    return 'FAILED';
  }

  const queued = await enqueueContactWebhook(db, message, endpoint);
  const result = await adapter.send({
    event: 'contact.submitted',
    endpoint,
    payload: {
      id: message.id,
      name: message.name,
      email: message.email,
      subject: message.subject,
      message: message.message,
      createdAt: message.createdAt,
    },
  });

  if (result.status === 'SENT') {
    await markWebhookDelivered(db, queued.id);
  } else {
    await markWebhookFailed(db, queued.id, result.detail ?? 'Webhook delivery failed');
  }

  await recordNotificationDelivery(db, {
    notificationId,
    channel: 'WEBHOOK',
    provider: result.provider,
    status: result.status,
    lastError: result.status === 'SENT' ? null : result.detail,
  });
  return result.status;
}

async function enqueueContactWebhook(
  db: SqlExecutor,
  message: ContactMessage,
  endpoint: string,
): Promise<{ id: string }> {
  return enqueueWebhookDelivery(db, {
    event: 'contact.submitted',
    endpoint,
    payload: {
      id: message.id,
      name: message.name,
      email: message.email,
      subject: message.subject,
      message: message.message,
      createdAt: message.createdAt,
    },
  });
}

/** Retries queued webhooks. Called by the integration page and the admin retry endpoint (§56). */
export async function processWebhookQueue(
  db: SqlExecutor,
  limit = 10,
): Promise<{ delivered: number; failed: number }> {
  const integration = await getIntegration(db, 'WEBHOOK');
  if (!integration?.isEnabled) return { delivered: 0, failed: 0 };

  const due = await listDueWebhookDeliveries(db, limit);
  if (due.length === 0) return { delivered: 0, failed: 0 };

  const adapter = webhookAdapter();
  if (!adapter.isConfigured()) {
    for (const item of due) {
      await markWebhookFailed(db, item.id, 'Webhook secret is not configured.');
    }
    return { delivered: 0, failed: due.length };
  }

  let delivered = 0;
  let failed = 0;
  for (const item of due) {
    const result = await adapter.send({
      event: item.event,
      endpoint: item.endpoint,
      payload: item.payload,
    });
    if (result.status === 'SENT') {
      await markWebhookDelivered(db, item.id);
      delivered += 1;
    } else {
      await markWebhookFailed(db, item.id, result.detail ?? 'Webhook delivery failed');
      failed += 1;
    }
  }
  return { delivered, failed };
}

export async function unreadNotificationCount(db: SqlExecutor): Promise<number> {
  return countUnreadNotifications(db);
}
