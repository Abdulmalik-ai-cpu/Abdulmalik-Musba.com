import { assertSameOrigin, hashIdentifier } from '@portfolio/security';
import { getServerEnv } from '@portfolio/config';

/** Client facts needed for throttling and audit, stored only as hashes (§120). */
export function requestIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || null;
}

export function requestMeta(request: Request): { ipHash: string | null; userAgent: string | null } {
  const env = getServerEnv();
  const ip = requestIp(request);
  const salt = env.ADMIN_IDENTIFIER_SALT ?? env.SITE_NAME;

  return {
    ipHash: ip ? hashIdentifier(ip, salt) : null,
    userAgent: request.headers.get('user-agent')?.slice(0, 400) ?? null,
  };
}

/** Rejects a state-changing request that did not originate from this site (§36 CSRF). */
export function assertRequestOrigin(request: Request): void {
  assertSameOrigin({
    origin: request.headers.get('origin'),
    host: request.headers.get('host'),
    forwardedHost: request.headers.get('x-forwarded-host'),
    siteUrl: getServerEnv().NEXT_PUBLIC_SITE_URL ?? null,
  });
}
