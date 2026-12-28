import { loginWithPassword } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authServiceOptions } from '@/lib/security/config';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { loginSchema, parseJson } from '@/lib/security/schemas';
import { attachSessionCookie } from '@/lib/security/session-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Password step of the admin login (§34). A second factor is requested when one is enrolled. */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const parsed = await parseJson(request, loginSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const result = await loginWithPassword(authServiceOptions(), {
    ...parsed.data,
    ...requestMeta(request),
  });

  switch (result.status) {
    case 'authenticated': {
      const response = jsonResponse({
        status: 'authenticated',
        user: result.session.user,
        expiresAt: result.session.expiresAt,
      });
      return attachSessionCookie(response, result.session);
    }
    case 'mfa_required':
      return jsonResponse({
        status: 'mfa_required',
        challengeToken: result.challengeToken,
        expiresAt: result.expiresAt,
      });
    case 'rate_limited':
      return errorResponse(
        429,
        'rate_limited',
        { retryAfterSeconds: result.retryAfterSeconds },
        { 'Retry-After': String(result.retryAfterSeconds) },
      );
    case 'locked':
      return errorResponse(
        429,
        'account_locked',
        { retryAfterSeconds: result.retryAfterSeconds },
        { 'Retry-After': String(result.retryAfterSeconds) },
      );
    case 'disabled':
      return errorResponse(403, 'account_disabled');
    case 'invalid_credentials':
    default:
      return errorResponse(401, 'invalid_credentials');
  }
}
