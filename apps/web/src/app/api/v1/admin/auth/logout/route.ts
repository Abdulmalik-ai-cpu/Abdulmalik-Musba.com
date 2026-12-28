import { logout } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authServiceOptions } from '@/lib/security/config';
import { readSessionToken } from '@/lib/security/cookies';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { clearSessionCookie } from '@/lib/security/session-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Revokes the session server-side and clears the cookie (§34). */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  await logout(authServiceOptions(), {
    token: readSessionToken(request.cookies),
    ...requestMeta(request),
  });

  return clearSessionCookie(jsonResponse({ status: 'signed_out' }));
}
