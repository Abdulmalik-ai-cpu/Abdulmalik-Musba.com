import { getDefaultPool, listNotifications } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'contact.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  return jsonResponse({ data: await listNotifications(getDefaultPool(), 100) });
}
