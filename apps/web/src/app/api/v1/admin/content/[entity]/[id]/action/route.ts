import {
  applyPublishAction,
  duplicateContent,
  getDefaultPool,
  isContentEntity,
  restoreContent,
  restoreRevision,
  withTransaction,
} from '@portfolio/database';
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

interface SegmentProps {
  params: Promise<{ entity: string; id: string }>;
}

const actionSchema = z.object({
  type: z.enum([
    'publish',
    'unpublish',
    'schedule',
    'archive',
    'unarchive',
    'review',
    'draft',
    'duplicate',
    'restore',
    'revision-restore',
  ]),
  scheduledFor: z.string().datetime({ offset: true }).nullable().optional(),
  summary: z.string().max(2000).nullable().optional(),
  version: z.number().int().min(1).optional(),
  slug: z.string().max(200).optional(),
});

const PUBLISH_TYPES = new Set([
  'publish',
  'unpublish',
  'schedule',
  'archive',
  'unarchive',
  'review',
  'draft',
]);

/**
 * Publishing and lifecycle actions (§12, §13, §85-§87). Publishing needs `content.publish`;
 * duplicating, trashing and rolling back need `content.write`.
 */
export async function POST(request: NextRequest, props: SegmentProps): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const { entity, id } = await props.params;
  if (!isContentEntity(entity)) return errorResponse(404, 'unknown_entity');

  const parsed = await parseJson(request, actionSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const permission = PUBLISH_TYPES.has(parsed.data.type) ? 'content.publish' : 'content.write';
  const guard = await authorizeAdminRequest(request, permission);
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const actor = actorFrom(request, guard.context);

  try {
    const result = await withTransaction(getDefaultPool(), async (tx) => {
      switch (parsed.data.type) {
        case 'unarchive':
          return applyPublishAction(tx, entity, id, { action: 'restore' }, actor);
        case 'duplicate':
          return duplicateContent(tx, entity, id, actor, { slug: parsed.data.slug });
        case 'restore':
          return restoreContent(tx, entity, id, actor);
        case 'revision-restore': {
          if (!parsed.data.version) {
            throw new Error('A version is required');
          }
          return restoreRevision(tx, entity, id, parsed.data.version, actor);
        }
        default:
          return applyPublishAction(
            tx,
            entity,
            id,
            {
              action: parsed.data.type,
              scheduledFor: parsed.data.scheduledFor ?? null,
              summary: parsed.data.summary ?? null,
            },
            actor,
          );
      }
    });

    revalidatePublicContent();
    return jsonResponse({ data: result });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
