import { describe, expect, it } from 'vitest';
import {
  buildClearedSessionCookie,
  buildSessionCookie,
  isSecureContext,
  readSessionToken,
} from '@/lib/security/cookies';
import { SESSION_COOKIE_NAME } from '@portfolio/security';

describe('session cookie', () => {
  it('is HttpOnly, SameSite=Strict, path-scoped and bound to an expiry', () => {
    const expiresAt = new Date('2026-12-27T21:00:00Z');
    const cookie = buildSessionCookie('token-value', expiresAt, true);

    expect(cookie.name).toBe(SESSION_COOKIE_NAME);
    expect(cookie.value).toBe('token-value');
    expect(cookie.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      expires: expiresAt,
    });
  });

  it('is cleared by expiring it immediately', () => {
    expect(buildClearedSessionCookie(true)).toMatchObject({
      name: SESSION_COOKIE_NAME,
      value: '',
      options: { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 0 },
    });
  });

  it('is only marked Secure where transport is protected', () => {
    expect(isSecureContext(null, 'production')).toBe(true);
    expect(isSecureContext('https://portfolio.example', 'development')).toBe(true);
    expect(isSecureContext('http://localhost:12000', 'development')).toBe(false);
    expect(isSecureContext(null, 'test')).toBe(false);
  });

  it('reads the token defensively', () => {
    const store = new Map([[SESSION_COOKIE_NAME, { value: 'abc' }]]);
    expect(readSessionToken({ get: (name: string) => store.get(name) })).toBe('abc');
    expect(readSessionToken({ get: () => ({ value: '' }) })).toBeNull();
    expect(readSessionToken({ get: () => undefined })).toBeNull();
  });
});
