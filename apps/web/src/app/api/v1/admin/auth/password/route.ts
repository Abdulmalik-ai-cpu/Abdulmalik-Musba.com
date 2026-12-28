import { changePassword } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { authServiceOptions } from '@/lib/security/config';
import { readSessionToken } from '@/lib/security/cookies';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson, passwordChangeSchema } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Changing the password requires the session and the current password (§34, §114). */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'security.manage');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, passwordChangeSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const token = readSessionToken(request.cookies);
  if (!token) return errorResponse(401, 'authentication_required');

  const result = await changePassword(authServiceOptions(), {
    token,
    ...parsed.data,
    ...requestMeta(request),
  });

  if (result.status === 'invalid_credentials') return errorResponse(401, 'invalid_credentials');
  if (result.status === 'weak_password') {
    return errorResponse(400, 'weak_password', { problems: result.problems });
  }

  return jsonResponse({ status: 'changed' });
}
