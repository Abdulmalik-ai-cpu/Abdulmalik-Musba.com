import { getActiveRedirectMap, getDefaultPool } from '@portfolio/database';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The active permanent-link register (§51). Middleware consumes it to answer 301s; the data is
 * public configuration, never content, and a failure simply means no redirect this request.
 */
export async function GET(): Promise<Response> {
  try {
    const map = await getActiveRedirectMap(getDefaultPool());
    return jsonResponse(
      { data: map },
      200,
      { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    );
  } catch {
    return errorResponse(503, 'unavailable', {}, { 'Cache-Control': 'no-store' });
  }
}
