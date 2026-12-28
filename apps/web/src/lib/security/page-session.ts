import 'server-only';
import { SESSION_COOKIE_NAME, validateSession, type SessionContext } from '@portfolio/security';
import { cookies } from 'next/headers';
import { authServiceOptions } from './config';

/**
 * Server-component session lookup (§34). The cookie is the only input; the session itself is
 * validated against the database on every request, so revocation takes effect immediately.
 */
export async function getAdminPageSession(): Promise<SessionContext | null> {
  const store = await cookies();
  return validateSession(authServiceOptions(), store.get(SESSION_COOKIE_NAME)?.value ?? null);
}
