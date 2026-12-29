import { getDefaultPool, recordAudit } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { processWebhookQueue } from '@/lib/notifications';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Retries queued outgoing webhooks (§56). The queue keeps failed deliveries for the owner. */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'integrations.manage');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const result = await processWebhookQueue(getDefaultPool(), 20);
  await recordAudit(getDefaultPool(), {
    action: 'WEBHOOK_RETRIED',
    entityType: 'webhook_delivery',
    metadata: result,
    ...actorFrom(request, guard.context),
  });

  return jsonResponse({ data: result });
}
