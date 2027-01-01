import { normalisePath } from '@portfolio/domain';
import { getDefaultPool, resolveRedirect } from '@portfolio/database';
import { NextResponse, type NextRequest } from 'next/server';
import { createRequestId, logApiRequest } from '@/lib/observability/access-log';

export const runtime = 'nodejs';

const DETAIL_PATH = /^\/(?:projects|research|publications|writing|pages)\/[^/]+$/;

/**
 * A renamed detail slug is answered here, before the dynamic page claims the URL. The catch-all
 * route can only answer paths no page owns, so a 301 for `/projects/old-slug` must happen in
 * middleware. Only detail paths pay for the lookup; section routes and unknown paths fall through.
 */
async function movedDetail(request: NextRequest): Promise<NextResponse | null> {
  const path = normalisePath(request.nextUrl.pathname);
  if (!DETAIL_PATH.test(path)) return null;

  try {
    const redirect = await resolveRedirect(getDefaultPool(), path);
    if (!redirect) return null;
    const target = /^https?:\/\//.test(redirect.toPath)
      ? redirect.toPath
      : new URL(redirect.toPath, request.nextUrl.origin).toString();
    return NextResponse.redirect(target, redirect.kind === 'PERMANENT' ? 301 : 302);
  } catch (error) {
    console.error('[middleware] redirect lookup failed', {
      name: error instanceof Error ? error.name : 'Unknown',
    });
    return null;
  }
}

/**
 * A per-request Content-Security-Policy with a nonce (§36). Next.js reads the nonce from this
 * request header and stamps its inline bootstrap scripts with it, so the policy can stay strict
 * without 'unsafe-inline' for scripts.
 */
export async function middleware(request: NextRequest): Promise<NextResponse> {
  const moved = await movedDetail(request);
  if (moved) return moved;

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
  if (isPrivateForCrawlers(request.nextUrl.pathname)) {
    response.headers.set('x-robots-tag', 'noindex, nofollow');
  }
  return response;
}

function isPrivateForCrawlers(pathname: string): boolean {
  return (
    pathname === '/search' ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/preview') ||
    pathname === '/api' ||
    pathname.startsWith('/api/')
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
