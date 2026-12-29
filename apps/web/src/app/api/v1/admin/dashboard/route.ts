import {
  checkDatabaseHealth,
  getDashboardFigures,
  getDefaultPool,
  publishDueContent,
  withTransaction,
} from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { getStorage } from '@/lib/storage';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { revalidatePublicContent } from '@/lib/public-cache';
import { errorResponse, jsonResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Real dashboard figures (§32, §66). Loading it also runs due scheduled publications, so the
 * counts and the public site agree on what has been published (§85). Everything here is read
 * from the database; nothing is estimated.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'admin.access');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  try {
    const db = getDefaultPool();
    const health = await checkDatabaseHealth(db);
    const promoted = await withTransaction(db, (tx) => publishDueContent(tx));
    const figures = await getDashboardFigures(db);
    if (promoted.length > 0) revalidatePublicContent();

    const { storage, bucket, root } = getStorage();
    let storageReachable = false;
    try {
      await storage.exists(bucket, 'health-probe');
      storageReachable = true;
    } catch {
      storageReachable = false;
    }

    return jsonResponse({
      data: {
        ...figures,
        promoted: promoted.length,
        health: {
          database: health.connected,
          schemaReady: health.schemaReady,
          appliedMigrations: health.appliedMigrations,
          storage: { root, bucket, reachable: storageReachable },
        },
      },
    });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
