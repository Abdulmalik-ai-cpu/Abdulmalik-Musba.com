import { permissionsFor } from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The authenticated principal and what it may do (§35). Purpose-built, no database rows. */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'admin.access');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  return jsonResponse({
    user: {
      id: guard.context.principal.userId,
      email: guard.context.principal.email,
      role: guard.context.principal.role,
    },
    permissions: permissionsFor(guard.context.principal.role),
    mfaEnabled: guard.context.mfaEnabled,
    expiresAt: guard.context.expiresAt,
  });
}
