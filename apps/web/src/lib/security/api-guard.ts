import {
  assertCan,
  type Permission,
  type SessionContext,
  validateSession,
} from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authServiceOptions } from './config';
import { readSessionToken } from './cookies';

/**
 * Guard for administrative API routes (§35, §57). Every handler under /api/v1/admin calls this
 * before touching data; a test scans the route tree so no handler can forget.
 */
export type GuardOutcome =
  | { ok: true; context: SessionContext }
  | { ok: false; status: 401 | 403; code: string };

export async function authorizeAdminRequest(
  request: NextRequest,
  permission: Permission,
): Promise<GuardOutcome> {
  const token = readSessionToken(request.cookies);
  const context = await validateSession(authServiceOptions(), token);

  if (!context) {
    return { ok: false, status: 401, code: 'authentication_required' };
  }

  try {
    assertCan(context.principal.role, permission);
  } catch {
    return { ok: false, status: 403, code: 'forbidden' };
  }

  return { ok: true, context };
}

/** For endpoints that must work with and without a session, such as logout. */
export async function currentAdminSession(request: NextRequest): Promise<SessionContext | null> {
  return validateSession(authServiceOptions(), readSessionToken(request.cookies));
}
