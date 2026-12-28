import { getServerEnv } from '@portfolio/config';
import type { AuthenticatedSession } from '@portfolio/security';
import type { NextResponse } from 'next/server';
import { buildClearedSessionCookie, buildSessionCookie, isSecureContext } from './cookies';

const secureContext = (): boolean =>
  isSecureContext(getServerEnv().NEXT_PUBLIC_SITE_URL ?? null, getServerEnv().NODE_ENV);

export function attachSessionCookie(
  response: NextResponse,
  session: AuthenticatedSession,
): NextResponse {
  const cookie = buildSessionCookie(session.token, session.expiresAt, secureContext());
  response.cookies.set({ name: cookie.name, value: cookie.value, ...cookie.options });
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  const cookie = buildClearedSessionCookie(secureContext());
  response.cookies.set({ name: cookie.name, value: cookie.value, ...cookie.options });
  return response;
}
