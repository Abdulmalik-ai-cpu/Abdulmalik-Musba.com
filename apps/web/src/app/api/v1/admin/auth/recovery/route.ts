import { resetPasswordWithRecovery } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authServiceOptions } from '@/lib/security/config';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson, recoverySchema } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Completes account recovery with a single-use token minted out of band by the owner-run CLI
 * (§114). There is no endpoint that issues tokens: a visitor cannot trigger a reset email.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const parsed = await parseJson(request, recoverySchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const result = await resetPasswordWithRecovery(authServiceOptions(), {
    ...parsed.data,
    ...requestMeta(request),
  });

  if (result.status === 'invalid_token') return errorResponse(400, 'invalid_recovery_token');
  if (result.status === 'weak_password') {
    return errorResponse(400, 'weak_password', { problems: result.problems });
  }

  return jsonResponse({ status: 'reset' });
}
