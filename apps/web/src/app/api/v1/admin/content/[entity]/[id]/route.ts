import {
  deleteContent,
  getContent,
  getDefaultPool,
  isContentEntity,
  updateContent,
  withTransaction,
} from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { entityUi } from '@/lib/admin/registry';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { revalidatePublicContent } from '@/lib/public-cache';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SegmentProps {
  params: Promise<{ entity: string; id: string }>;
}

export async function GET(request: NextRequest, props: SegmentProps): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity, id } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  try {
    return jsonResponse({ data: await getContent(getDefaultPool(), entity, id) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

const updateBodySchema = z.object({
  summary: z.string().max(2000).optional(),
  values: z.record(z.string(), z.unknown()),
});

export async function PATCH(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity, id } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  const parsed = await parseJson(request, updateBodySchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  // Validate the merged record, not the patch: schema defaults must never overwrite a stored
  // value the owner did not touch.
  let current: Record<string, unknown>;
  try {
    current = await getContent(getDefaultPool(), entity, id);
  } catch (error) {
    return contentErrorResponse(error);
  }

  const merged = { ...current, ...parsed.data.values };
  const validated = entityUi[entity].schema.safeParse(merged);
  if (!validated.success) {
    return errorResponse(400, 'invalid_request', {
      problems: validated.error.issues.map(
        (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
      ),
    });
  }

  try {
    const record = await withTransaction(getDefaultPool(), (tx) =>
      updateContent(
        tx,
        entity,
        id,
        validated.data as Record<string, unknown>,
        actorFrom(request, guard.context),
        {
          summary: parsed.data.summary ?? null,
        },
      ),
    );
    revalidatePublicContent();
    return jsonResponse({ data: record });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

/** Deletion is soft, and refused while a record is public: active -> archived -> deleted (§87). */
export async function DELETE(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity, id } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  try {
    await withTransaction(getDefaultPool(), (tx) =>
      deleteContent(tx, entity, id, actorFrom(request, guard.context)),
    );
    revalidatePublicContent();
    return jsonResponse({ data: { id, deleted: true } });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
