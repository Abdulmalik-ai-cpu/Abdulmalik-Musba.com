import {
  getContactMessage,
  getDefaultPool,
  recordAudit,
  updateContactStatus,
  withTransaction,
} from '@portfolio/database';
import { contactStatusUpdateSchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext): Promise<Response> {
  const guard = await authorizeAdminRequest(request, 'contact.read');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { id } = await context.params;
  try {
    const message = await getContactMessage(getDefaultPool(), id);
    if (!message) return errorResponse(404, 'not_found');
    return jsonResponse({ data: message });
  } catch (error) {
    return contentErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'contact.write');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const parsed = await parseJson(request, contactStatusUpdateSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const { id } = await context.params;
  try {
    const updated = await withTransaction(getDefaultPool(), async (tx) => {
      const previous = await getContactMessage(tx, id);
      if (!previous) return null;
      const message = await updateContactStatus(tx, id, parsed.data.status);
      await recordAudit(tx, {
        action: 'CONTACT_STATUS_CHANGED',
        actorUserId: guard.context.principal.userId,
        actorEmail: guard.context.principal.email,
        entityType: 'contact_message',
        entityId: id,
        metadata: { from: previous.status, to: message.status },
        ...actorFrom(request, guard.context),
      });
      return message;
    });

    if (!updated) return errorResponse(404, 'not_found');
    return jsonResponse({ data: updated });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
