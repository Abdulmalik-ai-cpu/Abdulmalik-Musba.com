import {
  createRedirect,
  getDefaultPool,
  listRedirects,
  withTransaction,
} from '@portfolio/database';
import { redirectInputSchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The permanent link register (§50, §51). Inactive rows stay visible as history. */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  try {
    return jsonResponse({ data: await listRedirects(getDefaultPool()) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'settings.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, redirectInputSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const created = await withTransaction(getDefaultPool(), (tx) =>
      createRedirect(tx, parsed.data, actorFrom(request, guard.context)),
    );
    return jsonResponse({ data: created }, 201);
  } catch (error) {
    return contentErrorResponse(error);
  }
}
