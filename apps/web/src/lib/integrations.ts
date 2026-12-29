import 'server-only';

import { getServerEnv } from '@portfolio/config';
import {
  getDefaultPool,
  getIntegration,
  getSiteSetting,
  listIntegrations,
  type Integration,
} from '@portfolio/database';
import type { IntegrationKind, IntegrationStatus } from '@portfolio/domain';
import {
  createHttpWebhookAdapter,
  createResendEmailAdapter,
  type EmailAdapter,
  type WebhookAdapter,
} from '@portfolio/integrations';

/**
 * Adapter switches (§30-§31). Configuration lives in the environment; the database stores only
 * whether an adapter is enabled and its last status. A missing secret makes the adapter
 * MISCONFIGURED rather than silently pretending to send.
 */

export interface IntegrationView extends Integration {
  configured: boolean;
  detail: string;
}

export function integrationStatusFor(
  kind: IntegrationKind,
  isEnabled: boolean,
): { status: IntegrationStatus; detail: string } {
  if (!isEnabled) return { status: 'DISCONNECTED', detail: 'Switched off.' };

  const env = getServerEnv();
  if (kind === 'EMAIL') {
    if (!env.RESEND_API_KEY || !env.CONTACT_FROM_EMAIL) {
      return {
        status: 'MISCONFIGURED',
        detail: 'Set RESEND_API_KEY and CONTACT_FROM_EMAIL to send email notifications.',
      };
    }
    return { status: 'CONNECTED', detail: 'Email notifications are configured.' };
  }

  if (kind === 'WEBHOOK') {
    if (!env.CONTACT_WEBHOOK_URL || !env.CONTACT_WEBHOOK_SECRET) {
      return {
        status: 'MISCONFIGURED',
        detail: 'Set CONTACT_WEBHOOK_URL and CONTACT_WEBHOOK_SECRET to deliver webhooks.',
      };
    }
    return { status: 'CONNECTED', detail: 'Signed webhook delivery is configured.' };
  }

  return { status: 'CONNECTED', detail: 'First-party analytics is built in.' };
}

export async function listIntegrationViews(): Promise<IntegrationView[]> {
  const rows = await listIntegrations(getDefaultPool());
  return rows.map((row) => {
    const state = integrationStatusFor(row.kind, row.isEnabled);
    return {
      ...row,
      status: state.status,
      configured: state.status === 'CONNECTED',
      detail: state.detail,
    };
  });
}

export function emailAdapter(): EmailAdapter {
  const env = getServerEnv();
  return createResendEmailAdapter({
    apiKey: env.RESEND_API_KEY,
    from: env.CONTACT_FROM_EMAIL,
  });
}

export function webhookAdapter(): WebhookAdapter {
  return createHttpWebhookAdapter({ secret: getServerEnv().CONTACT_WEBHOOK_SECRET });
}

export function webhookEndpoint(): string | null {
  return getServerEnv().CONTACT_WEBHOOK_URL ?? null;
}

export async function contactNotificationRecipient(): Promise<string | null> {
  const env = getServerEnv();
  if (env.CONTACT_NOTIFICATION_EMAIL) return env.CONTACT_NOTIFICATION_EMAIL;
  try {
    return (await getSiteSetting(getDefaultPool())).contactEmail;
  } catch {
    return null;
  }
}

export async function analyticsEnabled(): Promise<boolean> {
  try {
    const integration = await getIntegration(getDefaultPool(), 'ANALYTICS');
    return Boolean(integration?.isEnabled);
  } catch {
    return false;
  }
}
