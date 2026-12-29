import { getServerEnv } from '@portfolio/config';
import {
  countRecentContactAttempts,
  createContactMessage,
  getDefaultPool,
  markContactNotified,
  recordContactAttempt,
  withTransaction,
} from '@portfolio/database';
import { contactSubmissionSchema } from '@portfolio/validation';
import { NextResponse, type NextRequest } from 'next/server';
import {
  createContactNotification,
  deliverContactNotification,
} from '@/lib/notifications';
import { assertRequestOrigin, requestIp, requestMeta } from '@/lib/security/request';
import { parseJson } from '@/lib/security/schemas';
import { securityErrorResponse } from '@/lib/security/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_FILL_MS = 1_200;
const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1_000;

async function verifyTurnstile(token: string | undefined, ip: string | null): Promise<boolean> {
  const secret = getServerEnv().TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(8_000),
    });
    const result = (await response.json()) as { success?: boolean };
    return response.ok && result.success === true;
  } catch {
    return false;
  }
}

/**
 * Public contact endpoint (§43). Validation, origin, spam checks and rate limiting happen before
 * the message is stored. The response is deliberately generic: a visitor learns that the message
 * was accepted, not whether an email adapter is configured.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertRequestOrigin(request);
  } catch (error) {
    return securityErrorResponse(error);
  }

  const env = getServerEnv();
  const meta = requestMeta(request);
  const ipHash = meta.ipHash ?? 'unknown';
  const recent = await countRecentContactAttempts(
    getDefaultPool(),
    ipHash,
    env.CONTACT_RATE_LIMIT_WINDOW_MINUTES,
  );
  if (recent >= env.CONTACT_RATE_LIMIT_MAX) {
    await recordContactAttempt(getDefaultPool(), { ipHash, outcome: 'RATE_LIMITED' });
    return NextResponse.json(
      { error: 'rate_limited', message: 'Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(env.CONTACT_RATE_LIMIT_WINDOW_MINUTES * 60) },
      },
    );
  }

  const parsed = await parseJson(request, contactSubmissionSchema);
  if (!parsed.ok) {
    await recordContactAttempt(getDefaultPool(), { ipHash, outcome: 'INVALID' });
    return NextResponse.json(
      { error: 'invalid_request', problems: parsed.problems },
      { status: 400 },
    );
  }

  const input = parsed.data;

  // A hidden field and a minimum fill time are cheap, effective bot filters. Both return the
  // same accepted response so a bot cannot tune its behaviour from the status code.
  if (input.website && input.website.trim() !== '') {
    await recordContactAttempt(getDefaultPool(), { ipHash, outcome: 'HONEYPOT' });
    return NextResponse.json({ status: 'accepted' }, { status: 202 });
  }

  if (input.startedAt !== undefined) {
    const age = Date.now() - input.startedAt;
    if (age < MIN_FILL_MS || age > MAX_FORM_AGE_MS || age < 0) {
      await recordContactAttempt(getDefaultPool(), { ipHash, outcome: 'TOO_FAST' });
      return NextResponse.json({ status: 'accepted' }, { status: 202 });
    }
  }

  if (!(await verifyTurnstile(input.turnstileToken, requestIp(request)))) {
    await recordContactAttempt(getDefaultPool(), { ipHash, outcome: 'TURNSTILE_FAILED' });
    return NextResponse.json(
      { error: 'spam_rejected', message: 'The spam check did not pass.' },
      { status: 400 },
    );
  }

  try {
    const created = await withTransaction(getDefaultPool(), async (tx) => {
      const message = await createContactMessage(tx, {
        name: input.name,
        email: input.email,
        subject: input.subject,
        message: input.message,
        sourcePath: input.sourcePath ?? null,
        ipHash: meta.ipHash,
        userAgent: meta.userAgent,
      });
      const notificationId = await createContactNotification(tx, message);
      await markContactNotified(tx, message.id);
      await recordContactAttempt(tx, { ipHash, outcome: 'ACCEPTED' });
      return { message, notificationId };
    });

    // Delivery happens after the durable write. A provider outage must not lose the message or
    // make the visitor submit it again; the inbox remains the source of truth.
    try {
      await deliverContactNotification(getDefaultPool(), created.notificationId, created.message);
    } catch (error) {
      console.error('[contact] notification delivery failed', {
        name: error instanceof Error ? error.name : 'Unknown',
      });
    }

    return NextResponse.json({ status: 'accepted' }, { status: 202 });
  } catch (error) {
    console.error('[contact] submission failed', {
      name: error instanceof Error ? error.name : 'Unknown',
    });
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}
