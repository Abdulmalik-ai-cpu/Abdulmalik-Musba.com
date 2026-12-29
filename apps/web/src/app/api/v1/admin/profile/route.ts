import { getAdminProfile, getDefaultPool, savePerson, withTransaction } from '@portfolio/database';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { revalidatePublicContent } from '@/lib/public-cache';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((value) => (value === '' ? null : value))
    .optional();

const personSchema = z.object({
  fullName: z.string().trim().min(1).max(300).optional(),
  displayName: optionalText(200),
  professionalTitle: optionalText(200),
  shortIntro: optionalText(500),
  profileMediaId: z.uuid().nullable().optional(),
  locationText: optionalText(200),
  nationalityText: optionalText(120),
  pronouns: optionalText(60),
  contactEmail: z
    .union([z.email(), z.literal(''), z.null()])
    .transform((value) => (value === '' ? null : value))
    .optional(),
});

/** The canonical identity (§8) plus its biography versions (§88). */
export async function GET(request: NextRequest): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'content.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  try {
    return jsonResponse({ data: await getAdminProfile(getDefaultPool()) });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function PUT(request: NextRequest): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'content.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, personSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  try {
    const person = await withTransaction(getDefaultPool(), (tx) =>
      savePerson(tx, parsed.data as Record<string, unknown>, actorFrom(request, guard.context)),
    );
    revalidatePublicContent();
    return jsonResponse({ data: person });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
