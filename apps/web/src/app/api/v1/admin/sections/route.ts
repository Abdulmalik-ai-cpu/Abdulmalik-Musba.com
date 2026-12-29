import {
  getDefaultPool,
  getSectionSettings,
  updateSectionSettings,
  withTransaction,
} from '@portfolio/database';
import { sectionSettingListSchema } from '@portfolio/validation';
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

/** Section switches (§107): a disabled section disappears from the public site, not only its link. */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  try {
    return jsonResponse({ data: await getSectionSettings(getDefaultPool()) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function PUT(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'settings.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, sectionSettingListSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const saved = await withTransaction(getDefaultPool(), (tx) =>
      updateSectionSettings(tx, parsed.data.sections, actorFrom(request, guard.context)),
    );
    revalidatePublicContent();
    return jsonResponse({ data: saved });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
