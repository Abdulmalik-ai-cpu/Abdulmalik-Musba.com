/**
 * Edge-safe redirect lookup (§50, §51). Middleware cannot open a database connection, so the
 * active redirect register is read from a small internal endpoint and cached for a short while.
 * The matching function itself is pure and unit-tested.
 */

export type RedirectMap = Readonly<Record<string, string>>;

const CACHE_TTL_MS = 30_000;
const FAILURE_TTL_MS = 10_000;

interface CacheState {
  map: RedirectMap;
  expiresAt: number;
}

let cache: CacheState | null = null;

/** A trailing slash is not a different address; the root keeps its single slash. */
export function normalisePath(pathname: string): string {
  const withoutSlash = pathname.replace(/\/+$/, '');
  return withoutSlash === '' ? '/' : withoutSlash;
}

const safePath = /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/;

function isSafeTarget(target: string): boolean {
  if (target.startsWith('//') || target.includes('\\')) return false;
  // Percent-encoded separators can become a backslash or a second leading slash in a browser.
  if (/%5c|%2f/i.test(target)) return false;
  return /^https?:\/\//i.test(target) || safePath.test(target);
}

export function matchRedirect(map: RedirectMap, pathname: string): string | null {
  const target = map[normalisePath(pathname)];
  return target && isSafeTarget(target) ? target : null;
}

/** Keep the visitor's query string unless the target already defines one, and keep any fragment last. */
export function redirectLocation(target: string, search: string): string {
  if (search === '' || target.includes('?')) return target;

  const [path, fragment] = target.split('#', 2);
  return fragment === undefined ? `${target}${search}` : `${path}${search}#${fragment}`;
}

/** The endpoint is public read-only configuration; see the route for the database query. */
export async function loadRedirectMap(origin: string): Promise<RedirectMap> {
  if (cache && cache.expiresAt > Date.now()) return cache.map;

  try {
    const response = await fetch(new URL('/api/v1/redirects/map', origin), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`redirect map answered ${response.status}`);

    const payload = (await response.json()) as { data?: RedirectMap };
    const map = payload.data ?? {};
    cache = { map, expiresAt: Date.now() + CACHE_TTL_MS };
    return map;
  } catch {
    // A redirect failure must never break the site; keep the last known map, or none.
    cache = { map: cache?.map ?? {}, expiresAt: Date.now() + FAILURE_TTL_MS };
    return cache.map;
  }
}

/** Test hook: the module-level cache would otherwise leak between cases. */
export function resetRedirectCache(): void {
  cache = null;
}
