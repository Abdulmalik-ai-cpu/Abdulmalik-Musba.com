import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createResendEmailAdapter } from '../src/email';
import { createHttpWebhookAdapter } from '../src/webhook';

interface Received {
  url: string;
  headers: IncomingMessage['headers'];
  body: string;
}

let server: ReturnType<typeof createServer>;
let baseUrl: string;
let received: Received[] = [];
let respondWith = 200;

beforeAll(async () => {
  server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      body += chunk;
    });
    request.on('end', () => {
      received.push({ url: request.url ?? '', headers: request.headers, body });
      response.statusCode = respondWith;
      response.end(respondWith === 200 ? '{"ok":true}' : '{"error":"refused"}');
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe('email adapter (§44)', () => {
  it('reports SKIPPED when the provider key or sender is missing', async () => {
    const adapter = createResendEmailAdapter({});
    expect(adapter.isConfigured()).toBe(false);
    const result = await adapter.send({ to: 'owner@example.com', subject: 'Hi', text: 'Hello' });
    expect(result.status).toBe('SKIPPED');
  });

  it('posts the message to the provider and returns SENT', async () => {
    received = [];
    respondWith = 200;
    const adapter = createResendEmailAdapter({
      apiKey: 'test-key',
      from: 'site@example.com',
      endpoint: `${baseUrl}/emails`,
    });

    const result = await adapter.send({
      to: 'owner@example.com',
      subject: 'New contact message',
      text: 'A visitor wrote in.',
      replyTo: 'visitor@example.com',
    });

    expect(result).toEqual({ status: 'SENT', provider: 'resend' });
    expect(received).toHaveLength(1);
    expect(received[0]?.headers.authorization).toBe('Bearer test-key');
    const payload = JSON.parse(received[0]?.body ?? '{}') as Record<string, unknown>;
    expect(payload.to).toEqual(['owner@example.com']);
    expect(payload.reply_to).toBe('visitor@example.com');
  });

  it('returns FAILED without throwing when the provider refuses', async () => {
    received = [];
    respondWith = 422;
    const adapter = createResendEmailAdapter({
      apiKey: 'test-key',
      from: 'site@example.com',
      endpoint: `${baseUrl}/emails`,
    });
    const result = await adapter.send({ to: 'owner@example.com', subject: 'Hi', text: 'Hello' });
    expect(result.status).toBe('FAILED');
    expect(result.detail).toContain('422');
    respondWith = 200;
  });
});

describe('webhook adapter (§56)', () => {
  it('signs the timestamp and body, and delivers', async () => {
    received = [];
    respondWith = 200;
    const adapter = createHttpWebhookAdapter({ secret: 'signing-secret' });

    const result = await adapter.send({
      event: 'contact.submitted',
      endpoint: `${baseUrl}/hook`,
      payload: { id: 'message-id' },
    });

    expect(result.status).toBe('SENT');
    expect(received).toHaveLength(1);
    const delivered = received[0];
    expect(delivered?.headers['x-portfolio-event']).toBe('contact.submitted');
    const timestamp = String(delivered?.headers['x-portfolio-timestamp']);
    const expected = createHmac('sha256', 'signing-secret')
      .update(`${timestamp}.${delivered?.body}`)
      .digest('hex');
    expect(delivered?.headers['x-portfolio-signature']).toBe(`sha256=${expected}`);
  });

  it('refuses to send without a secret', async () => {
    const adapter = createHttpWebhookAdapter({});
    const result = await adapter.send({
      event: 'contact.submitted',
      endpoint: `${baseUrl}/hook`,
      payload: {},
    });
    expect(result.status).toBe('SKIPPED');
  });

  it('retries bounded failures and reports FAILED', async () => {
    received = [];
    respondWith = 500;
    const adapter = createHttpWebhookAdapter({
      secret: 'signing-secret',
      attempts: 2,
      sleepImpl: async () => undefined,
    });
    const result = await adapter.send({
      event: 'contact.submitted',
      endpoint: `${baseUrl}/hook`,
      payload: {},
    });
    expect(result.status).toBe('FAILED');
    expect(received).toHaveLength(2);
    respondWith = 200;
  });
});
