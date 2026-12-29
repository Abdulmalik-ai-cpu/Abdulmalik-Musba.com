import { createHmac } from 'node:crypto';
import type { DeliveryResult, WebhookAdapter, WebhookMessage } from './types';

export interface HttpWebhookOptions {
  secret?: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (milliseconds: number) => Promise<void>;
  attempts?: number;
}

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * Signed, retryable outgoing webhook adapter (§56). The signature covers the timestamp and the
 * exact JSON body, so a receiver can reject a replayed or altered payload. Retries are bounded.
 */
export function createHttpWebhookAdapter(options: HttpWebhookOptions = {}): WebhookAdapter {
  const secret = options.secret?.trim();
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleepImpl ?? defaultSleep;
  const attempts = Math.min(Math.max(options.attempts ?? 3, 1), 5);

  return {
    provider: 'http',
    isConfigured: () => Boolean(secret),
    async send(message: WebhookMessage): Promise<DeliveryResult> {
      if (!secret) {
        return { status: 'SKIPPED', provider: 'http', detail: 'Webhook secret is not configured' };
      }
      if (!/^https?:\/\//i.test(message.endpoint)) {
        return { status: 'FAILED', provider: 'http', detail: 'Webhook endpoint is not http(s)' };
      }

      const body = JSON.stringify({
        event: message.event,
        sentAt: new Date().toISOString(),
        data: message.payload,
      });
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const signature = createHmac('sha256', secret)
        .update(`${timestamp}.${body}`)
        .digest('hex');

      let lastError = 'Webhook request failed';
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          const response = await fetchImpl(message.endpoint, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-portfolio-event': message.event,
              'x-portfolio-timestamp': timestamp,
              'x-portfolio-signature': `sha256=${signature}`,
            },
            body,
            signal: AbortSignal.timeout(8_000),
          });

          if (response.ok) return { status: 'SENT', provider: 'http' };
          lastError = `Webhook endpoint returned ${response.status}`;
        } catch (error) {
          lastError = error instanceof Error ? error.message : 'Webhook request failed';
        }

        if (attempt < attempts) await sleep(250 * 2 ** (attempt - 1));
      }

      return { status: 'FAILED', provider: 'http', detail: lastError };
    },
  };
}
