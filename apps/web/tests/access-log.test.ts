import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { middleware } from '@/middleware';
import { setAccessLogSink, type AccessLogRecord } from '@/lib/observability/access-log';

const captured: AccessLogRecord[] = [];

const capture = (): void => {
  captured.length = 0;
  setAccessLogSink((record) => captured.push(record));
};

afterEach(() => {
  setAccessLogSink(null);
});

describe('api access log', () => {
  it('writes one line per API request without the query, the headers or the body', async () => {
    capture();
    const request = new NextRequest(
      'http://localhost:12000/api/v1/identity?access_token=should-not-appear',
      { headers: { cookie: 'portfolio_admin_session=secret-token' } },
    );

    const response = await middleware(request);

    expect(captured).toHaveLength(1);
    const record = captured[0];
    expect(record).toMatchObject({
      type: 'api_request',
      method: 'GET',
      path: '/api/v1/identity',
    });
    const serialized = JSON.stringify(record);
    expect(serialized).not.toContain('should-not-appear');
    expect(serialized).not.toContain('secret-token');
    expect(response.headers.get('x-request-id')).toBe(record?.requestId);
  });

  it('leaves page requests out of the log and still stamps the transport headers', async () => {
    capture();

    const response = await middleware(new NextRequest('http://localhost:12000/'));

    expect(captured).toHaveLength(0);
    expect(response.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers.get('Content-Security-Policy')).toContain('nonce-');
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('reuses a request id supplied by the caller', async () => {
    capture();

    const response = await middleware(
      new NextRequest('http://localhost:12000/api/v1/health', {
        headers: { 'x-request-id': 'upstream-id' },
      }),
    );

    expect(captured[0]?.requestId).toBe('upstream-id');
    expect(response.headers.get('x-request-id')).toBe('upstream-id');
  });
});
