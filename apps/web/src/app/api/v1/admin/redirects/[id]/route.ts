import { getDefaultPool, updateRedirect, withTransaction } from '@portfolio/database';
import { redirectUpdateSchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SegmentProps {
  params: Promise<{ id: string }>;
}

/** Editing a redirect never changes its source path; that address is the permanent one. */
export async function PATCH(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'settings.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await props.params;
  const parsed = await parseJson(request, redirectUpdateSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const updated = await withTransaction(getDefaultPool(), (tx) =>
      updateRedirect(tx, id, parsed.data, actorFrom(request, guard.context)),
    );
    return jsonResponse({ data: updated });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
