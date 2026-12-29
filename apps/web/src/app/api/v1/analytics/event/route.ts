import { getServerEnv } from '@portfolio/config';
import { getDefaultPool, recordAnalyticsEvent } from '@portfolio/database';
import { analyticsEventSchema } from '@portfolio/validation';
import { hashIdentifier } from '@portfolio/security';
import { NextResponse, type NextRequest } from 'next/server';
import { analyticsEnabled } from '@/lib/integrations';
import { requestIp } from '@/lib/security/request';
import { parseJson } from '@/lib/security/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function referrerHost(referrer: string | undefined): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * First-party page-view beacon (§42). It accepts a pathname only, stores no cookie and no raw IP,
 * and returns 204 even when analytics is switched off so the public site stays unaffected.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!(await analyticsEnabled())) return new NextResponse(null, { status: 204 });

  const parsed = await parseJson(request, analyticsEventSchema);
  if (!parsed.ok) return new NextResponse(null, { status: 204 });

  const path = parsed.data.path;
  if (
    path.startsWith('/admin') ||
    path.startsWith('/api') ||
    path.startsWith('/preview') ||
    path.includes('//')
  ) {
    return new NextResponse(null, { status: 204 });
  }

  const env = getServerEnv();
  const salt = env.ADMIN_IDENTIFIER_SALT ?? env.SITE_NAME;
  const ip = requestIp(request) ?? 'unknown';
  const userAgent = request.headers.get('user-agent') ?? '';
  const day = new Date().toISOString().slice(0, 10);
  const visitorHash = hashIdentifier(`${day}|${ip}|${userAgent}`, salt);

  try {
    await recordAnalyticsEvent(getDefaultPool(), {
      path,
      referrerHost: referrerHost(parsed.data.referrer),
      visitorHash,
    });
  } catch (error) {
    console.error('[analytics] event not recorded', {
      name: error instanceof Error ? error.name : 'Unknown',
    });
  }

  return new NextResponse(null, { status: 204 });
}
