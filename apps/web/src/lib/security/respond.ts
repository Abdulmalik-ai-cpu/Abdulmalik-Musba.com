import { SecurityError } from '@portfolio/security';
import { NextResponse } from 'next/server';
import { reportServerError } from '@/lib/observability/error-reporting';

/** JSON responses for the admin API (§57, §118). Errors carry a code, never a stack trace. */
export function jsonResponse(
  data: unknown,
  status = 200,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(data, { status, headers });
}

export function errorResponse(
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json({ error: code, ...extra }, { status, headers });
}

/** Maps a typed security failure onto its HTTP status; anything else becomes a generic 500. */
export function securityErrorResponse(error: unknown): NextResponse {
  if (error instanceof SecurityError) {
    return errorResponse(
      error.status,
      error.code,
      {},
      error.status === 429 ? { 'Retry-After': '900' } : undefined,
    );
  }

  reportServerError(error, { source: 'api', statusCode: 500 });
  console.error('[admin-api] unhandled failure', {
    name: error instanceof Error ? error.name : 'Unknown',
  });
  return errorResponse(500, 'internal_error');
}
