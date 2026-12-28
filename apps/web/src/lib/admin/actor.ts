import type { SessionContext } from '@portfolio/security';
import type { ContentActor } from '@portfolio/database';
import { requestMeta } from '@/lib/security/request';
import type { NextRequest } from 'next/server';

/** The actor recorded on revisions and audit entries (§14, §38). */
export function actorFrom(request: NextRequest, context: SessionContext): ContentActor {
  const meta = requestMeta(request);
  return {
    userId: context.principal.userId,
    email: context.principal.email,
    ipHash: meta.ipHash,
    userAgent: meta.userAgent,
  };
}
