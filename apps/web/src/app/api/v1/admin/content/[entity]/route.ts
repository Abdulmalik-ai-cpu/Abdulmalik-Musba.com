import {
  getDefaultPool,
  isContentEntity,
  listContent,
  createContent,
  withTransaction,
} from '@portfolio/database';
import { contentListQuerySchema } from '@portfolio/validation';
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
  params: Promise<{ entity: string }>;
}

/** List one content entity with search, filter, sort and pagination (§12, §76). */
export async function GET(request: NextRequest, props: SegmentProps): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  const url = new URL(request.url);
  const parsed = contentListQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return errorResponse(400, 'invalid_request');

  try {
    const result = await listContent(getDefaultPool(), entity, {
      ...parsed.data,
      includeDeleted: url.searchParams.get('deleted') === 'true',
      parentId: url.searchParams.get('parentId') ?? undefined,
    });
    return jsonResponse({
      data: result.rows,
      meta: { total: result.total, page: result.page, pageSize: result.pageSize },
    });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

const createBodySchema = z.object({
  parentId: z.uuid().optional(),
  summary: z.string().max(2000).optional(),
  values: z.record(z.string(), z.unknown()),
});

/** Create a record. Validation is the entity's own schema, not a second copy of it (§103). */
export async function POST(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { entity } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  const parsed = await parseJson(request, createBodySchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const validated = entityUi[entity].schema.safeParse(parsed.data.values);
  if (!validated.success) {
    return errorResponse(400, 'invalid_request', {
      problems: validated.error.issues.map(
        (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
      ),
    });
  }

  try {
    const record = await withTransaction(getDefaultPool(), (tx) =>
      createContent(
        tx,
        entity,
        validated.data as Record<string, unknown>,
        actorFrom(request, guard.context),
        {
          parentId: parsed.data.parentId ?? null,
          summary: parsed.data.summary ?? null,
        },
      ),
    );
    revalidatePublicContent();
    return jsonResponse({ data: record }, 201);
  } catch (error) {
    return contentErrorResponse(error);
  }
}
