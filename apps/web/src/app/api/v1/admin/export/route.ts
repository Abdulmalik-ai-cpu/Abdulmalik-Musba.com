import { exportContent, getDefaultPool } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Structured personal-data export (§69, §70). The response is the portable master copy:
 * content, relationships, media metadata and publication history. It is admin-only and is
 * never cached.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const url = new URL(request.url);
  const format = url.searchParams.get('format') ?? 'json';
  if (format !== 'json') {
    return errorResponse(400, 'unsupported_format', {
      message: 'Use format=json. The JSON export is the portable master copy.',
    });
  }

  try {
    const exported = await exportContent(getDefaultPool());
    const date = exported.exportedAt.slice(0, 10);

    return jsonResponse(exported, 200, {
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="portfolio-export-${date}.json"`,
    });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
