import {
  deleteMedia,
  getDefaultPool,
  getMedia,
  updateMedia,
  withTransaction,
} from '@portfolio/database';
import { mediaMetadataSchema } from '@portfolio/validation';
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

export async function GET(request: NextRequest, props: SegmentProps): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await props.params;

  try {
    return jsonResponse({ data: await getMedia(getDefaultPool(), id) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await props.params;
  const parsed = await parseJson(request, mediaMetadataSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const asset = await withTransaction(getDefaultPool(), (tx) =>
      updateMedia(
        tx,
        id,
        parsed.data as Record<string, unknown>,
        actorFrom(request, guard.context),
      ),
    );
    return jsonResponse({ data: asset });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await props.params;

  try {
    await withTransaction(getDefaultPool(), (tx) =>
      deleteMedia(tx, id, actorFrom(request, guard.context)),
    );
    return jsonResponse({ data: { id, deleted: true } });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
