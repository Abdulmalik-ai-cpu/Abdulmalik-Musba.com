import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { middleware } from '@/middleware';
import { resetRedirectCache } from '@/lib/redirects';
import { setAccessLogSink, type AccessLogRecord } from '@/lib/observability/access-log';

const captured: AccessLogRecord[] = [];

const capture = (): void => {
  captured.length = 0;
  setAccessLogSink((record) => captured.push(record));
};

beforeEach(() => {
  resetRedirectCache();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
});

afterEach(() => {
  setAccessLogSink(null);
  vi.unstubAllGlobals();
});

describe('permanent links (§51)', () => {
  it('answers a moved public address with 301 and keeps the query string', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ data: { '/projects/old-name': '/projects/new-name' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    const response = await middleware(
      new NextRequest('http://localhost:12000/projects/old-name?ref=search'),
    );

    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(
      'http://localhost:12000/projects/new-name?ref=search',
    );
  });

  it('does not redirect admin or API requests', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ data: { '/admin': '/elsewhere' } }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const response = await middleware(new NextRequest('http://localhost:12000/admin'));

    expect(response.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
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
