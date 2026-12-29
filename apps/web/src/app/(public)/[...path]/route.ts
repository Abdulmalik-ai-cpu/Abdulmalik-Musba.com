import { normalisePath } from '@portfolio/domain';
import { NextResponse, type NextRequest } from 'next/server';
import type { RedirectTarget } from '@/lib/public-discovery';
import { publicCopy } from '@/lib/public-copy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_HOPS = 4;

/**
 * Routing has already fallen through every real page, so this is the site's last word: a short
 * document in the brand colours that sends the visitor home (there is no layout to render here).
 */
function notFoundResponse(request: NextRequest): NextResponse {
  const home = new URL('/', request.nextUrl.origin).toString();
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>${publicCopy.errors.notFoundHeading}</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        color: #1b1b1f; background: #fbfaf7; padding: 2rem; }
      main { max-width: 34rem; }
      h1 { font-size: clamp(1.6rem, 3vw, 2.2rem); color: #102a72; margin: 0 0 0.75rem; }
      p { line-height: 1.6; margin: 0 0 1.5rem; }
      a { display: inline-block; padding: 0.55rem 1.25rem; border-radius: 6px;
        background: #102a72; color: #fbfaf7; text-decoration: none; }
      a:focus-visible { outline: 2px solid #102a72; outline-offset: 2px; }
    </style>
  </head>
  <body>
    <main>
      <h1>${publicCopy.errors.notFoundHeading}</h1>
      <p>${publicCopy.errors.notFoundBody}</p>
      <a href="${home}">${publicCopy.labels.home}</a>
    </main>
  </body>
</html>`;

  return new NextResponse(html, {
    status: 404,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'x-robots-tag': 'noindex',
      'cache-control': 'no-store',
    },
  });
}

async function lookup(path: string): Promise<RedirectTarget | null> {
  const { findRedirect } = await import('@/lib/public-discovery');
  return findRedirect(path);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  const requested = normalisePath(`/${path.join('/')}`);

  const visited = new Set<string>();
  let current = requested;
  let last: RedirectTarget | null = null;

  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    if (visited.has(current)) break;
    visited.add(current);

    const resolved = await lookup(current);
    if (!resolved) break;

    last = resolved;
    if (/^https?:\/\//.test(resolved.toPath)) break;
    current = resolved.toPath;
  }

  if (!last) return notFoundResponse(request);

  const target = /^https?:\/\//.test(last.toPath)
    ? last.toPath
    : new URL(last.toPath, request.nextUrl.origin).toString();

  return NextResponse.redirect(target, last.kind === 'PERMANENT' ? 301 : 302);
}
