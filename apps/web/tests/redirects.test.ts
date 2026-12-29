import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { middleware } from '@/middleware';
import {
  matchRedirect,
  normalisePath,
  redirectLocation,
  resetRedirectCache,
} from '@/lib/redirects';

const map = {
  '/articles': '/writing',
  '/projects/old-name': '/projects/new-name',
};

beforeEach(() => {
  resetRedirectCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetRedirectCache();
});

describe('permanent link matching (§50, §51)', () => {
  it('normalises trailing slashes but keeps the root', () => {
    expect(normalisePath('/projects/old-name/')).toBe('/projects/old-name');
    expect(normalisePath('/')).toBe('/');
    expect(normalisePath('')).toBe('/');
  });

  it('matches an exact path and returns null for anything else', () => {
    expect(matchRedirect(map, '/projects/old-name')).toBe('/projects/new-name');
    expect(matchRedirect(map, '/projects/old-name/')).toBe('/projects/new-name');
    expect(matchRedirect(map, '/projects/another-name')).toBeNull();
    expect(matchRedirect({ '/x': '//evil.test' }, '/x')).toBeNull();
    expect(matchRedirect({ '/x': '/\\evil.test' }, '/x')).toBeNull();
    expect(matchRedirect({ '/x': 'javascript:alert(1)' }, '/x')).toBeNull();
    expect(matchRedirect({ '/x': '/%5cevil.test' }, '/x')).toBeNull();
    expect(matchRedirect({ '/x': '/%2f%2fevil.test' }, '/x')).toBeNull();
  });

  it('keeps the visitor query string unless the target already has one', () => {
    expect(redirectLocation('/writing', '?page=2')).toBe('/writing?page=2');
    expect(redirectLocation('/writing?from=nav', '?page=2')).toBe('/writing?from=nav');
    expect(redirectLocation('/writing', '')).toBe('/writing');
    expect(redirectLocation('/writing#results', '?q=1')).toBe('/writing?q=1#results');
  });
});

describe('middleware 301 (§51)', () => {
  it('answers 301 with the mapped destination and the original query', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ data: map }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    const response = await middleware(
      new NextRequest('http://localhost:12000/articles?ref=menu'),
    );

    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(
      'http://localhost:12000/writing?ref=menu',
    );
  });

  it('leaves admin and API paths alone even when they appear in the map', async () => {
    const fetchMap = vi.fn(async () =>
      new Response(JSON.stringify({ data: { '/admin': '/writing', '/api/health': '/writing' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMap);

    const admin = await middleware(new NextRequest('http://localhost:12000/admin'));
    const api = await middleware(new NextRequest('http://localhost:12000/api/health'));

    expect(admin.status).toBe(200);
    expect(api.status).toBe(200);
    expect(fetchMap).not.toHaveBeenCalled();
  });

  it('serves the page when the redirect register is unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unavailable', { status: 503 })),
    );

    const response = await middleware(new NextRequest('http://localhost:12000/articles'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toContain('nonce-');
  });
});
