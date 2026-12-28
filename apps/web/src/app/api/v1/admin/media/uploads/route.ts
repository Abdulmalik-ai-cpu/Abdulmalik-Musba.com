import { recordAudit } from '@portfolio/database';
import { getDefaultPool } from '@portfolio/database';
import {
  UPLOAD_POLICIES,
  uploadKindValues,
  validateUpload,
  type UploadKind,
} from '@portfolio/security';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = UPLOAD_POLICIES.DOCUMENT.maxBytes + 1024 * 1024;
const SIGNATURE_BYTES = 32;

/**
 * Upload intake (§37). The file is validated before anything else happens: type, extension,
 * declared MIME, size and the actual magic bytes must agree. Storage itself belongs to the
 * Supabase project (D2), which is not provisioned yet, so a valid file is refused with 503
 * rather than pretending the upload succeeded.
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
  if (declaredLength > MAX_REQUEST_BYTES) {
    return errorResponse(413, 'payload_too_large');
  }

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

  const bytes = new Uint8Array(await file.slice(0, SIGNATURE_BYTES).arrayBuffer());
  const validation = validateUpload(
    {
      fileName: file.name,
      declaredMimeType: file.type,
      byteSize: file.size,
      content: bytes,
    },
    kind,
  );

  const meta = requestMeta(request);

  if (!validation.ok) {
    await recordAudit(getDefaultPool(), {
      action: 'MEDIA_UPLOAD_REJECTED',
      actorUserId: guard.context.principal.userId,
      actorEmail: guard.context.principal.email,
      entityType: 'media_asset',
      metadata: { code: validation.code, declaredType: file.type, byteSize: file.size },
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });
    return errorResponse(400, 'unsafe_upload', { code: validation.code, reason: validation.reason });
  }

  await recordAudit(getDefaultPool(), {
    action: 'MEDIA_UPLOAD_VALIDATED',
    actorUserId: guard.context.principal.userId,
    actorEmail: guard.context.principal.email,
    entityType: 'media_asset',
    metadata: { mimeType: validation.mimeType, byteSize: validation.byteSize },
    ipHash: meta.ipHash,
    userAgent: meta.userAgent,
  });

  return jsonResponse(
    {
      error: 'storage_not_configured',
      validated: {
        fileName: validation.fileName,
        mimeType: validation.mimeType,
        byteSize: validation.byteSize,
      },
    },
    503,
  );
}
