import { revokeOtherSessions } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { authServiceOptions } from '@/lib/security/config';
import { readSessionToken } from '@/lib/security/cookies';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Active sessions of the signed-in administrator (§34). */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'security.manage');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const token = readSessionToken(request.cookies);
  if (!token) return errorResponse(401, 'authentication_required');

  const { listSessions } = await import('@portfolio/security');
  const sessions = await listSessions(authServiceOptions(), { token });
  if (!sessions) return errorResponse(401, 'authentication_required');

  return jsonResponse({
    sessions: sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt,
      expiresAt: session.expiresAt,
      userAgent: session.userAgent,
      current: session.current,
    })),
  });
}

/** Revokes every other session, for example after a suspected compromise (§113). */
export async function DELETE(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'security.manage');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const token = readSessionToken(request.cookies);
  if (!token) return errorResponse(401, 'authentication_required');

  const revoked = await revokeOtherSessions(authServiceOptions(), {
    token,
    ...requestMeta(request),
  });

  return jsonResponse({ revoked });
}
