import { getDefaultPool, markNotificationRead, recordAudit } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'contact.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await context.params;
  await markNotificationRead(getDefaultPool(), id);
  await recordAudit(getDefaultPool(), {
    action: 'NOTIFICATION_READ',
    entityType: 'notification',
    entityId: id,
    ...actorFrom(request, guard.context),
  });

  return jsonResponse({ data: { id, isRead: true } });
}
