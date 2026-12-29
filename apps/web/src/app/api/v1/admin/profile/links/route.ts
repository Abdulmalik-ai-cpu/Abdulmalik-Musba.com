import { addExternalProfile, getDefaultPool, withTransaction } from '@portfolio/database';
import { externalProfileInputSchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { revalidatePublicContent } from '@/lib/public-cache';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, externalProfileInputSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    await withTransaction(getDefaultPool(), (tx) =>
      addExternalProfile(
        tx,
        {
          kind: parsed.data.kind,
          url: parsed.data.url,
          label: parsed.data.label,
          isPrimary: parsed.data.isPrimary,
          visibility: parsed.data.visibility,
        },
        actorFrom(request, guard.context),
      ),
    );
    revalidatePublicContent();
    return jsonResponse({ data: { saved: true } }, 201);
  } catch (error) {
    return contentErrorResponse(error);
  }
}
