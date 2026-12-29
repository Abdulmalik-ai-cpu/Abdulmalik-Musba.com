import {
  getDefaultPool,
  recordAudit,
  setIntegrationEnabled,
  withTransaction,
} from '@portfolio/database';
import { integrationKindSchema, integrationToggleSchema } from '@portfolio/validation';
import type { NextRequest } from 'next/server';
import { actorFrom } from '@/lib/admin/actor';
import { contentErrorResponse } from '@/lib/admin/errors';
import { integrationStatusFor } from '@/lib/integrations';
import { authorizeAdminRequest } from '@/lib/security/api-guard';
import { assertRequestOrigin } from '@/lib/security/request';
import { errorResponse, jsonResponse, securityErrorResponse } from '@/lib/security/respond';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ kind: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<Response> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const guard = await authorizeAdminRequest(request, 'integrations.manage');
  if (!guard.ok) return errorResponse(guard.status, guard.code);

  const { kind } = await context.params;
  const kindParsed = integrationKindSchema.safeParse(kind);
  if (!kindParsed.success) return errorResponse(404, 'not_found');

  const parsed = await parseJson(request, integrationToggleSchema);
  if (!parsed.ok) return errorResponse(400, 'invalid_request', { problems: parsed.problems });

  const state = integrationStatusFor(kindParsed.data, parsed.data.isEnabled);

  try {
    const updated = await withTransaction(getDefaultPool(), async (tx) => {
      const integration = await setIntegrationEnabled(
        tx,
        kindParsed.data,
        parsed.data.isEnabled,
        state.status,
        state.status === 'MISCONFIGURED' ? state.detail : null,
      );
      await recordAudit(tx, {
        action: 'INTEGRATION_UPDATED',
        entityType: 'integration',
        entityId: kindParsed.data,
        metadata: { isEnabled: parsed.data.isEnabled, status: state.status },
        ...actorFrom(request, guard.context),
      });
      return integration;
    });

    return jsonResponse({
      data: { ...updated, configured: state.status === 'CONNECTED', detail: state.detail },
    });
  } catch (error) {
    return contentErrorResponse(error);
  }
}
