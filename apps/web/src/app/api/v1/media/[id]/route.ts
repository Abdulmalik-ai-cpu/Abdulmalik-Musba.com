import { getDefaultPool, getMediaStorageReference } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { getStorage } from '@/lib/storage';
import { currentAdminSession } from '@/lib/security/api-guard';
import { errorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SegmentProps {
  params: Promise<{ id: string }>;
}

const CONTENT_DISPOSITION_SAFE = /[^A-Za-z0-9._-]/g;

/**
 * The only way bytes leave the platform (§16, §37, §52). Public assets are served as public;
 * private and admin-only ones require a live admin session. The storage path never appears in a
 * URL, so guessing a file is not possible.
 */
export async function GET(_request: NextRequest, props: SegmentProps): Promise<Response> {
  const { id } = await props.params;

  const db = getDefaultPool();
  const asset = await db.query<{ visibility: string; fileName: string; mimeType: string }>(
    `select visibility::text as visibility, file_name as "fileName", mime_type as "mimeType"
       from media_asset where id = $1 and deleted_at is null`,
    [id],
  );

  const row = asset.rows[0];
  if (!row) return errorResponse(404, 'not_found');

  if (row.visibility === 'PUBLIC') {
    return serve(id, row, 'public, max-age=3600');
  }

  const session = await currentAdminSession(_request);
  if (!session) {
    return errorResponse(401, 'authentication_required');
  }

  return serve(id, row, 'private, no-store');
}

async function serve(
  id: string,
  row: { fileName: string; mimeType: string },
  cacheControl: string,
): Promise<Response> {
  const reference = await getMediaStorageReference(getDefaultPool(), id);
  if (!reference) return errorResponse(404, 'not_found');

  const { storage } = getStorage();
  const object = await storage.read(reference.bucket, reference.path);
  if (!object) return errorResponse(404, 'not_found');

  const safeName = row.fileName.replace(CONTENT_DISPOSITION_SAFE, '_');

  return new Response(new Uint8Array(object.body), {
    headers: {
      'content-type': row.mimeType,
      'content-length': String(object.body.byteLength),
      'cache-control': cacheControl,
      'content-disposition': `inline; filename="${safeName}"`,
      'x-content-type-options': 'nosniff',
    },
  });
}
