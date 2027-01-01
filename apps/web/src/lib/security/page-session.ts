import 'server-only';
import { SESSION_COOKIE_NAME, validateSession, type SessionContext } from '@portfolio/security';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { authServiceOptions } from './config';

/**
 * Server-component session lookup (§34). The cookie is the only input; the session itself is
 * validated against the database on every request, so revocation takes effect immediately.
 *
 * Wrapped in React `cache()`: a layout and the page below it both ask for the session, and this
 * makes that one database round trip per request instead of one per component.
 */
export const getAdminPageSession = cache(async (): Promise<SessionContext | null> => {
  const store = await cookies();
  return validateSession(authServiceOptions(), store.get(SESSION_COOKIE_NAME)?.value ?? null);
});
