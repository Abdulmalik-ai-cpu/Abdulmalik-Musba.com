import { getDefaultPool, listContactMessages } from '@portfolio/database';
import { contactListQuerySchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Contact inbox list (§43). Private: only an authenticated Super Admin can read it. */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'contact.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const url = new URL(request.url);
  const parsed = contactListQuerySchema.safeParse({
    status: url.searchParams.get('status') ?? undefined,
    page: url.searchParams.get('page') ?? undefined,
  });
  if (!parsed.success) return errorResponse(400, 'invalid_request');

  try {
    return jsonResponse({ data: await listContactMessages(getDefaultPool(), parsed.data) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
