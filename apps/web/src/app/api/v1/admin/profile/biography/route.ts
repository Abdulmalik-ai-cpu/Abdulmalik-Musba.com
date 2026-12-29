import { getDefaultPool, saveBiography, withTransaction } from '@portfolio/database';
import { biographyInputSchema } from '@portfolio/validation';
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

/**
 * Writing a biography appends a version; older versions stay readable (§14, §88). Nothing is
 * overwritten, which is what makes an earlier introduction recoverable.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, biographyInputSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const biography = await withTransaction(getDefaultPool(), (tx) =>
      saveBiography(
        tx,
        {
          kind: parsed.data.kind,
          contentMd: parsed.data.contentMd,
          changeSummary: parsed.data.changeSummary ?? null,
        },
        actorFrom(request, guard.context),
      ),
    );
    revalidatePublicContent();
    return jsonResponse({ data: biography }, 201);
  } catch (error) {
    return contentErrorResponse(error);
  }
}
