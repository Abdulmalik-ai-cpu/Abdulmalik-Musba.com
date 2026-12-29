import { ContactError, ContentError } from '@portfolio/database';
import type { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/security/respond';
import { reportServerError } from '@/lib/observability/error-reporting';

/**
 * Maps a CMS failure onto a coded response. The message is written for the owner, the code for
 * the client; neither ever carries a stack trace or a SQL fragment (§78).
 */
export function contentErrorResponse(error: unknown): NextResponse {
  if (error instanceof ContentError || error instanceof ContactError) {
    return errorResponse(error.status, error.code, { message: error.message });
  }

  reportServerError(error, { source: 'api', statusCode: 500 });
  console.error('[admin-content] unhandled failure', {
    name: error instanceof Error ? error.name : 'Unknown',
  });
  return errorResponse(500, 'internal_error');
}
