import { listAuditEntries } from '@portfolio/database';
import { getDefaultPool } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { auditQuerySchema } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The audit trail is readable by an authorized administrator (§38). */
export async function GET(request: NextRequest): Promise<Response> {
  try {
    const guard = await authorizeAdminRequest(request, 'audit.read');
    if (!guard.ok) return errorResponse(guard.status, guard.code);

    const query = auditQuerySchema.safeParse({
      limit: new URL(request.url).searchParams.get('limit') ?? undefined,
    });
    if (!query.success) return errorResponse(400, 'invalid_request');

    const entries = await listAuditEntries(getDefaultPool(), { limit: query.data.limit ?? 50 });

    return jsonResponse({
      entries: entries.map((entry) => ({
        id: entry.id,
        action: entry.action,
        actorEmail: entry.actorEmail,
        entityType: entry.entityType,
        entityId: entry.entityId,
        metadata: entry.metadata,
        createdAt: entry.createdAt,
      })),
    });
  } catch (error) {
    return securityErrorResponse(error);
  }
}
