import { getDefaultPool, removeExternalProfile, withTransaction } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { revalidatePublicContent } from '@/lib/public-cache';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SegmentProps {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await props.params;

  try {
    await withTransaction(getDefaultPool(), (tx) =>
      removeExternalProfile(tx, id, actorFrom(request, guard.context)),
    );
    revalidatePublicContent();
    return jsonResponse({ data: { id, removed: true } });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
