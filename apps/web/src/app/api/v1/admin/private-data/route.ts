import {
  getDefaultPool,
  getPrivatePersonalData,
  recordAudit,
  savePrivatePersonalData,
} from '@portfolio/database';
import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin, requestMeta } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((value) => (value === '' ? null : value));

const PRIVATE_FIELDS = [
  'legalName',
  'dateOfBirth',
  'phone',
  'postalAddress',
  'emergencyContact',
  'notes',
] as const;

type PrivateFields = Partial<Record<(typeof PRIVATE_FIELDS)[number], string | null>>;

/** Whether each field holds a value. The audit trail records shape, never content (§38, §120). */
const presence = (record: PrivateFields | null): Record<string, boolean> =>
  Object.fromEntries(PRIVATE_FIELDS.map((field) => [field, (record?.[field] ?? null) !== null]));

const privateDataSchema = z.object({
  legalName: optionalText(200),
  dateOfBirth: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(''), z.null()])
    .transform((value) => (value === '' ? null : value)),
  phone: optionalText(60),
  postalAddress: optionalText(500),
  emergencyContact: optionalText(500),
  notes: optionalText(4000),
});

/**
 * Private personal data (§112). It lives in its own table, is only reachable from an
 * authenticated admin session, and is never joined by a public query.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'admin.access');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const data = await getPrivatePersonalData(getDefaultPool());
  return jsonResponse({
    data: data ?? {
      legalName: null,
      dateOfBirth: null,
      phone: null,
      postalAddress: null,
      emergencyContact: null,
      notes: null,
      updatedAt: null,
    },
  });
}

export async function PUT(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'settings.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, privateDataSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const db = getDefaultPool();
  const previous = await getPrivatePersonalData(db);
  const saved = await savePrivatePersonalData(db, parsed.data);
  const meta = requestMeta(request);

  await recordAudit(db, {
    action: 'PRIVATE_DATA_UPDATED',
    actorUserId: guard.context.principal.userId,
    actorEmail: guard.context.principal.email,
    entityType: 'private_personal_data',
    metadata: {
      fields: Object.entries(parsed.data)
        .filter(([, value]) => value !== null)
        .map(([field]) => field),
    },
    previousState: presence(previous),
    resultingState: presence(saved),
    ipHash: meta.ipHash,
    userAgent: meta.userAgent,
  });

  return jsonResponse({ data: saved });
}
