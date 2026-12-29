import { NextResponse, type NextRequest } from 'next/server';
import { createRequestId, logApiRequest } from '@/lib/observability/access-log';
import { loadRedirectMap, matchRedirect, redirectLocation } from '@/lib/redirects';

/**
 * A per-request Content-Security-Policy with a nonce (§36). Next.js reads the nonce from this
 * request header and stamps its inline bootstrap scripts with it, so the policy can stay strict
 * without 'unsafe-inline' for scripts.
 */
export async function middleware(request: NextRequest): Promise<NextResponse> {
  if (shouldResolveRedirect(request)) {
    const target = matchRedirect(
      await loadRedirectMap(request.nextUrl.origin),
      request.nextUrl.pathname,
    );
    if (target) {
      const location = redirectLocation(target, request.nextUrl.search);
      const destination = /^https?:\/\//i.test(location)
        ? location
        : new URL(location, request.url).toString();
      return NextResponse.redirect(destination, 301);
    }
  }

  const nonce = createNonce();
  const requestId = request.headers.get('x-request-id') ?? createRequestId();

  if (request.nextUrl.pathname.startsWith('/api/')) {
    logApiRequest({
      requestId,
      method: request.method,
      path: request.nextUrl.pathname,
      at: new Date(),
    });
  }

  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    'upgrade-insecure-requests',
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('x-pathname', request.nextUrl.pathname);
  requestHeaders.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('x-request-id', requestId);
  return response;
}

/** Admin, API and framework asset paths are never redirect sources (§50). */
function shouldResolveRedirect(request: NextRequest): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const path = request.nextUrl.pathname;
  return !(
    path.startsWith('/api/') ||
    path.startsWith('/admin') ||
    path.startsWith('/_next/') ||
    path === '/favicon.ico'
  );
}

function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
