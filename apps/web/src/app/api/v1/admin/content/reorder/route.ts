import {
  getDefaultPool,
  isContentEntity,
  reorderContent,
  withTransaction,
} from '@portfolio/database';
import { reorderSchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { revalidatePublicContent } from '@/lib/public-cache';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = reorderSchema.extend({ entity: z.string().min(3).max(40) });

/** Reordering writes display_order for the whole list, so the result is deterministic (§12). */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, bodySchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  if (!isContentEntity(parsed.data.entity)) return errorResponse(404, 'unknown_entity');

  try {
    await withTransaction(getDefaultPool(), (tx) =>
      reorderContent(tx, parsed.data.entity, parsed.data.ids, actorFrom(request, guard.context)),
    );
    revalidatePublicContent();
    return jsonResponse({ data: { reordered: parsed.data.ids.length } });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
