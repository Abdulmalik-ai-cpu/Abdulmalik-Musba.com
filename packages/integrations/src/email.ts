import type { DeliveryResult, EmailAdapter, EmailMessage } from './types';

export interface ResendEmailOptions {
  apiKey?: string;
  from?: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Resend-compatible HTTP email adapter (§30, §44). The platform stores no email credentials and
 * the adapter never logs the API key. A missing key or sender is reported as SKIPPED, never as a
 * successful send.
 */
export function createResendEmailAdapter(options: ResendEmailOptions = {}): EmailAdapter {
  const apiKey = options.apiKey?.trim();
  const from = options.from?.trim();
  const endpoint = options.endpoint?.trim() || 'https://api.resend.com/emails';
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    provider: 'resend',
    isConfigured: () => Boolean(apiKey && from),
    async send(message: EmailMessage): Promise<DeliveryResult> {
      if (!apiKey || !from || !message.to) {
        return {
          status: 'SKIPPED',
          provider: 'resend',
          detail: 'Email delivery is not configured',
        };
      }

      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            reply_to: message.replyTo,
          }),
          signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
          const detail = await response.text().catch(() => '');
          return {
            status: 'FAILED',
            provider: 'resend',
            detail: `Email provider returned ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
          };
        }

        return { status: 'SENT', provider: 'resend' };
      } catch (error) {
        return {
          status: 'FAILED',
          provider: 'resend',
          detail: error instanceof Error ? error.message : 'Email provider request failed',
        };
      }
    },
  };
}
