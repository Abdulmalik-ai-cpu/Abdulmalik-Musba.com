import { getAnalyticsSummary, getDefaultPool, getIntegration } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Analytics numbers are read only from recorded events; a disconnected adapter returns no data. */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'analytics.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const integration = await getIntegration(getDefaultPool(), 'ANALYTICS');
  if (!integration?.isEnabled) {
    return jsonResponse({ data: { connected: false, summary: null } });
  }

  return jsonResponse({
    data: { connected: true, summary: await getAnalyticsSummary(getDefaultPool(), 30) },
  });
}
