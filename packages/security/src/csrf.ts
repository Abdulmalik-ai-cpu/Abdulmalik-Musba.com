import { CsrfError } from './errors';

/**
 * Cross-site request forgery protection (§36). State-changing requests must declare an Origin
 * that matches the host serving the request or the configured site URL; a missing Origin is a
 * rejection, not a pass, because browsers always send it for cross-origin form posts.
 */
export interface RequestOriginInput {
  origin?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  siteUrl?: string | null;
}

function parseOrigin(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function hostOf(value: string): string | null {
  const url = parseOrigin(value.includes('://') ? value : `https://${value}`);
  return url ? url.host.toLowerCase() : null;
}

export function isSameOriginRequest(input: RequestOriginInput): boolean {
  if (!input.origin) return false;
  const origin = parseOrigin(input.origin);
  if (!origin || (origin.protocol !== 'https:' && origin.protocol !== 'http:')) return false;

  const allowed = new Set<string>();
  for (const candidate of [input.host, input.forwardedHost?.split(',')[0]?.trim()]) {
    const host = candidate ? hostOf(candidate) : null;
    if (host) allowed.add(host);
  }
  if (input.siteUrl) {
    const siteHost = hostOf(input.siteUrl);
    if (siteHost) allowed.add(siteHost);
  }

  return allowed.has(origin.host.toLowerCase());
}

export function assertSameOrigin(input: RequestOriginInput): void {
  if (!isSameOriginRequest(input)) {
    throw new CsrfError();
  }
}
