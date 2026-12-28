import { beginMfaEnrolment, confirmMfaEnrolment, disableMfa } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { authServiceOptions } from '@/lib/security/config';
import { readSessionToken } from '@/lib/security/cookies';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { mfaConfirmSchema, mfaDisableSchema, parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Second-factor enrolment (§34): POST starts it and returns the secret exactly once, PUT confirms
 * it with a code, DELETE removes it after re-entering the password.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
    const guard = await authorizeAdminRequest(request, 'security.manage');
    if (!guard.ok) return errorResponse(guard.status, guard.code);

    const token = readSessionToken(request.cookies);
    if (!token) return errorResponse(401, 'authentication_required');

    const result = await beginMfaEnrolment(authServiceOptions(), { token });
    if (result.status === 'already_enrolled') return errorResponse(409, 'already_enrolled');

    return jsonResponse({ secret: result.secret, otpauthUri: result.otpauthUri });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

export async function PUT(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
    const guard = await authorizeAdminRequest(request, 'security.manage');
    if (!guard.ok) return errorResponse(guard.status, guard.code);

    const parsed = await parseJson(request, mfaConfirmSchema);
    if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

    const token = readSessionToken(request.cookies);
    if (!token) return errorResponse(401, 'authentication_required');

    const result = await confirmMfaEnrolment(authServiceOptions(), {
      token,
      code: parsed.data.code,
      ...requestMeta(request),
    });

    if (result.status === 'no_pending_enrolment') return errorResponse(409, 'no_pending_enrolment');
    if (result.status === 'invalid_code') return errorResponse(401, 'invalid_code');

    return jsonResponse({ status: 'enrolled' });
  } catch (error) {
    return securityErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
    const guard = await authorizeAdminRequest(request, 'security.manage');
    if (!guard.ok) return errorResponse(guard.status, guard.code);

    const parsed = await parseJson(request, mfaDisableSchema);
    if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

    const token = readSessionToken(request.cookies);
    if (!token) return errorResponse(401, 'authentication_required');

    const result = await disableMfa(authServiceOptions(), {
      token,
      password: parsed.data.password,
      ...requestMeta(request),
    });

    if (result.status === 'invalid_credentials') return errorResponse(401, 'invalid_credentials');
    if (result.status === 'not_enrolled') return errorResponse(409, 'not_enrolled');

    return jsonResponse({ status: 'disabled' });
  } catch (error) {
    return securityErrorResponse(error);
  }
}
