import { getDefaultPool, isContentEntity, listRevisions } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SegmentProps {
  params: Promise<{ entity: string; id: string }>;
}

/** The revision list the owner inspects before rolling back (§14). */
export async function GET(request: NextRequest, props: SegmentProps): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity, id } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  try {
    return jsonResponse({ data: await listRevisions(getDefaultPool(), entity, id) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
