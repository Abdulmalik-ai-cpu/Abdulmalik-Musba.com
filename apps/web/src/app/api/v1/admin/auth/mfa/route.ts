import { completeMfaChallenge } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authServiceOptions } from '@/lib/security/config';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { mfaChallengeSchema, parseJson } from '@/lib/security/schemas';
import { attachSessionCookie } from '@/lib/security/session-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Second step of the admin login (§34): a single-use challenge plus a TOTP code. */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const parsed = await parseJson(request, mfaChallengeSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const result = await completeMfaChallenge(authServiceOptions(), {
    ...parsed.data,
    ...requestMeta(request),
  });

  if (result.status === 'invalid_challenge') return errorResponse(400, 'challenge_expired');
  if (result.status === 'rate_limited') {
    return errorResponse(
      429,
      'rate_limited',
      { retryAfterSeconds: result.retryAfterSeconds },
      { 'Retry-After': String(result.retryAfterSeconds) },
    );
  }
  if (result.status === 'invalid_code') return errorResponse(401, 'invalid_code');

  const response = jsonResponse({
    status: 'authenticated',
    user: result.session.user,
    expiresAt: result.session.expiresAt,
  });
  return attachSessionCookie(response, result.session);
}
