import { getDefaultPool, listMedia } from '@portfolio/database';
import { mediaListQuerySchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The media library listing (§15): search, filter by kind and visibility, paged. */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const url = new URL(request.url);
  const parsed = mediaListQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return errorResponse(400, 'invalid_request');

  try {
    const result = await listMedia(getDefaultPool(), parsed.data);
    return jsonResponse({
      data: result.rows,
      meta: { total: result.total, page: result.page, pageSize: result.pageSize },
    });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
