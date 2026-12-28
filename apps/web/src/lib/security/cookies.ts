import { SESSION_COOKIE_NAME } from '@portfolio/security';

/**
 * The administrative session cookie (§34, §36): HttpOnly so scripts cannot read it,
 * SameSite=Strict so it is never sent cross-site, Secure whenever the site is served over HTTPS,
 * and scoped to the admin area.
 */
export interface CookieDescriptor {
  name: string;
  value: string;
  options: {
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'strict';
    path: string;
    expires?: Date;
    maxAge?: number;
  };
}

export function isSecureContext(siteUrl: string | null, nodeEnv: string): boolean {
  if (nodeEnv === 'production') return true;
  return siteUrl?.startsWith('https://') ?? false;
}

export function buildSessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean,
): CookieDescriptor {
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    options: {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/',
      expires: expiresAt,
    },
  };
}

export function buildClearedSessionCookie(secure: boolean): CookieDescriptor {
  return {
    name: SESSION_COOKIE_NAME,
    value: '',
    options: {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/',
      maxAge: 0,
    },
  };
}

export function readSessionToken(cookies: {
  get(name: string): { value: string } | undefined;
}): string | null {
  const value = cookies.get(SESSION_COOKIE_NAME)?.value;
  return value && value.length > 0 ? value : null;
}
