import { getDefaultPool, getRevision, isContentEntity } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SegmentProps {
  params: Promise<{ entity: string; id: string; version: string }>;
}

export async function GET(request: NextRequest, props: SegmentProps): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity, id, version } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  const parsed = Number(version);
  if (!Number.isInteger(parsed) || parsed < 1) return errorResponse(400, 'invalid_request');

  try {
    return jsonResponse({ data: await getRevision(getDefaultPool(), entity, id, parsed) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
