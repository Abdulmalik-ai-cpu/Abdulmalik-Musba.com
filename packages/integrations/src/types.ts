/** Adapter contracts for the integrations that are actually built (§30, §31, §44, §56). */

export type AdapterStatus = 'SENT' | 'SKIPPED' | 'FAILED';

export interface DeliveryResult {
  status: AdapterStatus;
  provider: string;
  detail?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export interface EmailAdapter {
  readonly provider: string;
  isConfigured(): boolean;
  send(message: EmailMessage): Promise<DeliveryResult>;
}

export interface WebhookMessage {
  event: string;
  endpoint: string;
  payload: Record<string, unknown>;
}

export interface WebhookAdapter {
  readonly provider: string;
  isConfigured(): boolean;
  send(message: WebhookMessage): Promise<DeliveryResult>;
}
