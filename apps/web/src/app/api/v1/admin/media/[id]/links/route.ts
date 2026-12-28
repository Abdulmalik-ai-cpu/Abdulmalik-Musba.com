import {
  getDefaultPool,
  linkMedia,
  listMediaLinks,
  unlinkMedia,
  withTransaction,
} from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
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

const linkSchema = z.object({
  ownerEntity: z.string().min(3).max(40),
  ownerId: z.uuid(),
  role: z.enum(['COVER', 'GALLERY', 'ATTACHMENT', 'ICON']).default('GALLERY'),
});

/** Which records use this asset (§15 "associated entities", §19). */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const url = new URL(request.url);
  const ownerEntity = url.searchParams.get('ownerEntity') ?? '';
  const ownerId = url.searchParams.get('ownerId') ?? '';
  if (!ownerId) return errorResponse(400, 'invalid_request');

  try {
    return jsonResponse({
      data: await listMediaLinks(getDefaultPool(), ownerEntity, ownerId),
    });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function POST(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await props.params;
  const parsed = await parseJson(request, linkSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const linkId = await withTransaction(getDefaultPool(), (tx) =>
      linkMedia(
        tx,
        {
          mediaId: id,
          ownerEntity: parsed.data.ownerEntity,
          ownerId: parsed.data.ownerId,
          role: parsed.data.role,
        },
        actorFrom(request, guard.context),
      ),
    );
    return jsonResponse({ data: { linkId } }, 201);
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const linkId = new URL(request.url).searchParams.get('linkId') ?? '';
  if (!linkId) return errorResponse(400, 'invalid_request');

  try {
    await withTransaction(getDefaultPool(), (tx) =>
      unlinkMedia(tx, linkId, actorFrom(request, guard.context)),
    );
    return jsonResponse({ data: { linkId, removed: true } });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
