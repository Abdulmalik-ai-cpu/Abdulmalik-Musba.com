import {
  createMedia,
  getDefaultPool,
  recordAudit,
  updateMedia,
  withTransaction,
} from '@portfolio/database';
import {
  UPLOAD_POLICIES,
  uploadKindValues,
  validateUpload,
  type UploadKind,
} from '@portfolio/security';
import { buildObjectKey, sha256 } from '@portfolio/storage';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getStorage } from '@/lib/storage';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = UPLOAD_POLICIES.DOCUMENT.maxBytes + 1024 * 1024;
const SIGNATURE_BYTES = 32;

const metadataSchema = z.object({
  title: z.string().trim().max(200).optional(),
  visibility: z.enum(['PUBLIC', 'UNLISTED', 'PRIVATE', 'ADMIN_ONLY']).default('PRIVATE'),
  altText: z.string().trim().max(500).optional(),
  caption: z.string().trim().max(1000).optional(),
});

/**
 * Upload intake (§15, §37). The file is validated first — name, extension, declared type, size
 * and magic bytes — then written through the storage port and recorded in the media library.
 * A file that fails validation is never stored, and the failure is audited.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'media.upload');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (declaredLength > MAX_REQUEST_BYTES) return errorResponse(413, 'payload_too_large');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, 'invalid_request', { problems: ['Expected multipart form data.'] });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return errorResponse(400, 'invalid_request', { problems: ['The "file" field is required.'] });
  }

  const kindParam = String(form.get('kind') ?? 'IMAGE').toUpperCase();
  if (!uploadKindValues.includes(kindParam as UploadKind)) {
    return errorResponse(400, 'invalid_request', { problems: ['Unknown upload kind.'] });
  }
  const kind = kindParam as UploadKind;

  const body = Buffer.from(await file.arrayBuffer());
  const signature = new Uint8Array(body.subarray(0, SIGNATURE_BYTES));

  const validation = validateUpload(
    {
      fileName: file.name,
      declaredMimeType: file.type,
      byteSize: file.size,
      content: signature,
    },
    kind,
  );

  const meta = requestMeta(request);
  const actor = actorFrom(request, guard.context);

  if (!validation.ok) {
    await recordAudit(getDefaultPool(), {
      action: 'MEDIA_UPLOAD_REJECTED',
      actorUserId: actor.userId,
      actorEmail: actor.email,
      entityType: 'media_asset',
      metadata: { code: validation.code, declaredType: file.type, byteSize: file.size },
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });
    return errorResponse(400, 'unsafe_upload', {
      code: validation.code,
      reason: validation.reason,
    });
  }

  const metadata = metadataSchema.parse({
    title: form.get('title') ?? undefined,
    visibility: (form.get('visibility') as string | null) ?? 'PRIVATE',
    altText: form.get('altText') ?? undefined,
    caption: form.get('caption') ?? undefined,
  });

  const { storage, bucket } = getStorage();
  const key = buildObjectKey(validation.fileName);

  try {
    await storage.put({ bucket, key, body, contentType: validation.mimeType });
  } catch {
    return errorResponse(503, 'storage_unavailable');
  }

  try {
    const asset = await withTransaction(getDefaultPool(), async (tx) => {
      const created = await createMedia(
        tx,
        {
          title: metadata.title ?? null,
          bucket,
          path: key,
          fileName: validation.fileName,
          mimeType: validation.mimeType,
          byteSize: validation.byteSize,
          mediaKind: kind === 'IMAGE' ? 'IMAGE' : 'DOCUMENT',
          checksumSha256: sha256(body),
          visibility: metadata.visibility,
        },
        actor,
      );

      if (!metadata.altText && !metadata.caption) return created;

      return updateMedia(
        tx,
        created.id,
        { altText: metadata.altText ?? null, caption: metadata.caption ?? null },
        actor,
      );
    });

    return jsonResponse({ data: asset }, 201);
  } catch (error) {
    await storage.remove(bucket, key);
    return contentErrorResponse(error);
  }
}
