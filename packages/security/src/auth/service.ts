import {
  activateAdminMfa,
  consumeLoginChallenge,
  consumeRecoveryToken,
  countFailuresSince,
  countLoginFailures,
  createAdminSession,
  createAdminUser,
  createLoginChallenge,
  createRecoveryToken,
  findAdminUserByEmail,
  findAdminUserById,
  findSessionWithUserByTokenHash,
  listAdminSessions,
  listRecentLoginAttempts,
  recordAcceptedTotpCounter,
  recordAudit,
  recordAuthPasswordChange,
  recordLoginAttempt,
  recordLoginFailure,
  recordLoginSuccess,
  releaseLoginChallenge,
  revokeAdminSession,
  revokeOtherAdminSessions,
  setAdminPendingMfa,
  touchAdminSession,
  updateAdminMfa,
  updateAdminPassword,
  type AdminSessionSummary,
  type AdminUserRecord,
  type AuditEntryInput,
  type LoginAttemptSummary,
  type LoginOutcome,
  type SqlExecutor,
} from '@portfolio/database';
import {
  DEFAULT_LOGIN_CHALLENGE_MINUTES,
  DEFAULT_RECOVERY_TOKEN_MINUTES,
  DEFAULT_SESSION_ABSOLUTE_MINUTES,
  DEFAULT_SESSION_IDLE_MINUTES,
  DEFAULT_THROTTLE_POLICY,
  DEFAULT_TOTP_WINDOW,
  MAX_TOTP_WINDOW,
  SESSION_TOUCH_INTERVAL_SECONDS,
  type ThrottlePolicy,
} from '../constants';
import { decryptString, encryptString } from '../crypto';
import { SecurityError, SecurityNotConfiguredError } from '../errors';
import {
  assertPasswordPolicy,
  checkPasswordPolicy,
  hashPassword,
  verifyPassword,
} from '../password';
import { AdminPrincipal, type AdminRole } from '../policy';
import { buildOtpauthUri, generateTotpSecret, verifyTotpCode } from '../totp';
import { createOpaqueToken, hashIdentifier, hashToken, normalizeEmail } from '../tokens';
import type { SupabaseAuthProvider } from '../supabase/admin';
import { evaluateThrottle } from './throttle';

/**
 * The authentication service (§34). It owns login, the second factor, session lifetime, password
 * changes, account recovery and the audit entries that prove each step happened. Transport
 * concerns (cookies, HTTP status) live in the application layer.
 */
export interface AuthPolicy {
  absoluteMinutes: number;
  idleMinutes: number;
  challengeMinutes: number;
  recoveryMinutes: number;
  throttle: ThrottlePolicy;
  /** Accepted TOTP drift in 30-second steps, clamped to `MAX_TOTP_WINDOW`. */
  totpWindow: number;
}

export interface AuthServiceOptions {
  db: SqlExecutor;
  /** AES-256-GCM key protecting the TOTP seed. Without it MFA enrolment fails closed. */
  encryptionKey?: Buffer | null;
  /** Salt for hashed emails and IPs written to the attempt ledger (§120). */
  identifierSalt?: string;
  policy?: Partial<AuthPolicy>;
  now?: () => Date;
  issuer?: string;
  /** Server-only Supabase Auth adapter. Required for rows with an authUserId. */
  supabaseAuth?: SupabaseAuthProvider | null;
}

export interface AuthRequestMeta {
  ipHash?: string | null;
  userAgent?: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  role: AdminRole;
  mfaEnabled: boolean;
  lastLoginAt: Date | null;
}

export interface AuthenticatedSession {
  sessionId: string;
  token: string;
  expiresAt: Date;
  user: SessionUser;
}

export type LoginResult =
  | { status: 'authenticated'; session: AuthenticatedSession }
  | { status: 'mfa_required'; challengeToken: string; expiresAt: Date }
  | { status: 'invalid_credentials' }
  | { status: 'rate_limited'; retryAfterSeconds: number }
  | { status: 'locked'; retryAfterSeconds: number }
  | { status: 'disabled' };

export type MfaResult =
  | { status: 'authenticated'; session: AuthenticatedSession }
  | { status: 'invalid_challenge' }
  | { status: 'invalid_code' }
  | { status: 'rate_limited'; retryAfterSeconds: number };

export interface SessionContext {
  sessionId: string;
  expiresAt: Date;
  idleExpiresAt: Date;
  principal: AdminPrincipal;
  mfaEnabled: boolean;
}

interface Resolved {
  db: SqlExecutor;
  encryptionKey: Buffer | null;
  identifierSalt: string;
  policy: AuthPolicy;
  now: () => Date;
  issuer: string;
  supabaseAuth: SupabaseAuthProvider | null;
}

const IDENTIFIER_LIMIT = 320;
const USER_AGENT_LIMIT = 400;

function resolveOptions(options: AuthServiceOptions): Resolved {
  return {
    db: options.db,
    encryptionKey: options.encryptionKey ?? null,
    identifierSalt: options.identifierSalt ?? 'portfolio-admin-identifiers',
    policy: {
      absoluteMinutes: options.policy?.absoluteMinutes ?? DEFAULT_SESSION_ABSOLUTE_MINUTES,
      idleMinutes: options.policy?.idleMinutes ?? DEFAULT_SESSION_IDLE_MINUTES,
      challengeMinutes: options.policy?.challengeMinutes ?? DEFAULT_LOGIN_CHALLENGE_MINUTES,
      recoveryMinutes: options.policy?.recoveryMinutes ?? DEFAULT_RECOVERY_TOKEN_MINUTES,
      throttle: options.policy?.throttle ?? DEFAULT_THROTTLE_POLICY,
      totpWindow: clampTotpWindow(options.policy?.totpWindow),
    },
    now: options.now ?? (() => new Date()),
    issuer: options.issuer ?? 'Personal Portfolio',
    supabaseAuth: options.supabaseAuth ?? null,
  };
}

const minutesFrom = (from: Date, count: number): Date => new Date(from.getTime() + count * 60_000);

function clampTotpWindow(value: number | undefined): number {
  if (!Number.isInteger(value)) return DEFAULT_TOTP_WINDOW;
  return Math.min(Math.max(value as number, 0), MAX_TOTP_WINDOW);
}

const truncate = (value: string | null | undefined, limit: number): string | null => {
  if (!value) return null;
  return value.length > limit ? value.slice(0, limit) : value;
};

const toSessionUser = (user: AdminUserRecord): SessionUser => ({
  id: user.id,
  email: user.email,
  role: user.role,
  mfaEnabled: user.mfaSecretEncrypted !== null && user.mfaEnrolledAt !== null,
  lastLoginAt: user.lastLoginAt,
});

let dummyHash: Promise<string> | null = null;
/** Verifying against a real hash keeps the unknown-email path as slow as the known one. */
function timingHash(): Promise<string> {
  dummyHash ??= hashPassword(createOpaqueToken(24));
  return dummyHash;
}

/**
 * Verifies a password through the authority that owns it. Legacy rows keep the local scrypt path
 * until the owner links them to Supabase Auth; linked rows never fall back to a local hash.
 */
async function verifyUserPassword(
  ctx: Resolved,
  user: AdminUserRecord,
  password: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (user.authUserId) {
    if (!ctx.supabaseAuth) throw new SecurityNotConfiguredError('SUPABASE_SECRET_KEY');
    const authenticated = await ctx.supabaseAuth.signInWithPassword({
      email: user.email,
      password,
    });
    if (!authenticated) return { valid: false, needsRehash: false };
    if (authenticated.id !== user.authUserId) {
      throw new SecurityError(
        'Supabase Auth returned a different administrator identity',
        'auth_identity_mismatch',
        502,
      );
    }
    return { valid: true, needsRehash: false };
  }

  if (!user.passwordHash) return { valid: false, needsRehash: false };
  return verifyPassword(password, user.passwordHash);
}

async function updateUserPassword(
  ctx: Resolved,
  user: AdminUserRecord,
  newPassword: string,
): Promise<void> {
  if (user.authUserId) {
    if (!ctx.supabaseAuth) throw new SecurityNotConfiguredError('SUPABASE_SECRET_KEY');
    await ctx.supabaseAuth.updatePassword(user.authUserId, newPassword);
    await recordAuthPasswordChange(ctx.db, user.id);
    return;
  }
  await updateAdminPassword(ctx.db, user.id, await hashPassword(newPassword));
}

async function audit(ctx: Resolved, entry: AuditEntryInput): Promise<void> {
  await recordAudit(ctx.db, entry);
}

async function issueSession(
  ctx: Resolved,
  user: AdminUserRecord,
  meta: AuthRequestMeta,
): Promise<AuthenticatedSession> {
  const now = ctx.now();
  const token = createOpaqueToken();
  const expiresAt = minutesFrom(now, ctx.policy.absoluteMinutes);
  const idleExpiresAt = minutesFrom(now, ctx.policy.idleMinutes);

  const session = await createAdminSession(ctx.db, {
    userId: user.id,
    tokenHash: hashToken(token),
    idleExpiresAt: idleExpiresAt > expiresAt ? expiresAt : idleExpiresAt,
    expiresAt,
    ipHash: meta.ipHash ?? null,
    userAgent: truncate(meta.userAgent, USER_AGENT_LIMIT),
    now,
  });

  await recordLoginSuccess(ctx.db, user.id, now);
  await recordLoginAttempt(ctx.db, {
    emailHash: hashIdentifier(normalizeEmail(user.email), ctx.identifierSalt),
    ipHash: meta.ipHash ?? null,
    outcome: 'SUCCESS',
    at: now,
  });

  return {
    sessionId: session.id,
    token,
    expiresAt,
    user: { ...toSessionUser(user), lastLoginAt: now },
  };
}

export async function loginWithPassword(
  options: AuthServiceOptions,
  input: { email: string; password: string } & AuthRequestMeta,
): Promise<LoginResult> {
  const ctx = resolveOptions(options);
  const now = ctx.now();
  const email = normalizeEmail(input.email).slice(0, IDENTIFIER_LIMIT);
  const emailHash = hashIdentifier(email, ctx.identifierSalt);
  const ipHash = input.ipHash ?? null;

  const failures = await countLoginFailures(ctx.db, {
    emailHash,
    ipHash,
    since: minutesFrom(now, -ctx.policy.throttle.windowMinutes),
  });

  const user = await findAdminUserByEmail(ctx.db, email);
  const decision = evaluateThrottle(
    {
      emailFailures: failures.emailFailures,
      ipFailures: failures.ipFailures,
      lockedUntil: user?.lockedUntil ?? null,
    },
    ctx.policy.throttle,
    now,
  );

  if (!decision.allowed) {
    const outcome: LoginOutcome = decision.reason === 'locked' ? 'LOCKED' : 'RATE_LIMITED';
    await recordLoginAttempt(ctx.db, { emailHash, ipHash, outcome, at: now });
    await audit(ctx, {
      action: 'LOGIN_BLOCKED',
      actorUserId: user?.id ?? null,
      actorEmail: email,
      entityType: 'admin_user',
      entityId: user?.id ?? null,
      metadata: { reason: decision.reason },
      ipHash,
      userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
    });
    return decision.reason === 'locked'
      ? { status: 'locked', retryAfterSeconds: decision.retryAfterSeconds }
      : { status: 'rate_limited', retryAfterSeconds: decision.retryAfterSeconds };
  }

  if (!user) {
    // The password is still verified against a real hash so timing does not reveal the account.
    await verifyPassword(input.password, await timingHash());
    await recordLoginAttempt(ctx.db, { emailHash, ipHash, outcome: 'UNKNOWN_EMAIL', at: now });
    await audit(ctx, {
      action: 'LOGIN_FAILED',
      actorEmail: email,
      entityType: 'admin_user',
      metadata: { reason: 'unknown_email' },
      ipHash,
      userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
    });
    return { status: 'invalid_credentials' };
  }

  const verification = await verifyUserPassword(ctx, user, input.password);

  if (!verification.valid) {
    const failedLoginCount = user.failedLoginCount + 1;
    const shouldLock = failedLoginCount >= ctx.policy.throttle.lockAfterFailures;
    await recordLoginFailure(ctx.db, user.id, {
      failedLoginCount: shouldLock ? 0 : failedLoginCount,
      lockedUntil: shouldLock ? minutesFrom(now, ctx.policy.throttle.lockMinutes) : null,
    });
    await recordLoginAttempt(ctx.db, { emailHash, ipHash, outcome: 'BAD_PASSWORD', at: now });
    await audit(ctx, {
      action: 'LOGIN_FAILED',
      actorUserId: user.id,
      actorEmail: user.email,
      entityType: 'admin_user',
      entityId: user.id,
      metadata: { reason: 'bad_password', failedLoginCount },
      ipHash,
      userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
    });
    return { status: 'invalid_credentials' };
  }

  if (user.status !== 'ACTIVE') {
    await audit(ctx, {
      action: 'LOGIN_FAILED',
      actorUserId: user.id,
      actorEmail: user.email,
      entityType: 'admin_user',
      entityId: user.id,
      metadata: { reason: 'account_disabled' },
      ipHash,
      userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
    });
    return { status: 'disabled' };
  }

  if (verification.needsRehash) {
    await updateAdminPassword(ctx.db, user.id, await hashPassword(input.password));
  }

  if (user.mfaSecretEncrypted && user.mfaEnrolledAt) {
    const challengeToken = createOpaqueToken();
    const expiresAt = minutesFrom(now, ctx.policy.challengeMinutes);
    await createLoginChallenge(ctx.db, {
      userId: user.id,
      tokenHash: hashToken(challengeToken),
      expiresAt,
    });
    return { status: 'mfa_required', challengeToken, expiresAt };
  }

  const session = await issueSession(ctx, user, input);
  await audit(ctx, {
    action: 'LOGIN_SUCCESS',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_session',
    entityId: session.sessionId,
    metadata: { mfa: false },
    ipHash,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return { status: 'authenticated', session };
}

type SecondFactorCheck =
  { status: 'ok'; counter: number } | { status: 'invalid' } | { status: 'replay' };

async function verifySecondFactor(
  ctx: Resolved,
  user: AdminUserRecord,
  code: string,
  secretEncrypted: string,
): Promise<SecondFactorCheck> {
  if (!ctx.encryptionKey) throw new SecurityNotConfiguredError('AUTH_ENCRYPTION_KEY');

  let secret: string;
  try {
    secret = decryptString(secretEncrypted, ctx.encryptionKey);
  } catch {
    throw new SecurityError('The stored second factor cannot be read', 'mfa_unreadable', 500);
  }

  const verification = verifyTotpCode(secret, code, {
    at: Math.floor(ctx.now().getTime() / 1000),
    window: ctx.policy.totpWindow,
  });
  if (!verification.valid || verification.counter === undefined) return { status: 'invalid' };

  if (user.lastTotpCounter !== null && verification.counter <= user.lastTotpCounter) {
    return { status: 'replay' };
  }

  return { status: 'ok', counter: verification.counter };
}

export async function completeMfaChallenge(
  options: AuthServiceOptions,
  input: { challengeToken: string; code: string } & AuthRequestMeta,
): Promise<MfaResult> {
  const ctx = resolveOptions(options);
  const now = ctx.now();
  const challengeHash = hashToken(input.challengeToken);
  const claimed = await consumeLoginChallenge(ctx.db, challengeHash, now);

  if (!claimed) return { status: 'invalid_challenge' };

  const user = await findAdminUserById(ctx.db, claimed.userId);
  if (!user || user.status !== 'ACTIVE' || !user.mfaSecretEncrypted) {
    return { status: 'invalid_challenge' };
  }

  const emailHash = hashIdentifier(user.email, ctx.identifierSalt);
  const ipHash = input.ipHash ?? null;

  // The second factor is as guessable as a password step, so it is throttled the same way. The
  // challenge is released on a rejected code, which is only safe while this guard holds.
  const failures = await countLoginFailures(ctx.db, {
    emailHash,
    ipHash,
    since: minutesFrom(now, -ctx.policy.throttle.windowMinutes),
  });
  const decision = evaluateThrottle(
    {
      emailFailures: failures.emailFailures,
      ipFailures: failures.ipFailures,
      lockedUntil: user.lockedUntil,
    },
    ctx.policy.throttle,
    now,
  );

  if (!decision.allowed) {
    await releaseLoginChallenge(ctx.db, challengeHash, now);
    return { status: 'rate_limited', retryAfterSeconds: decision.retryAfterSeconds };
  }

  const result = await verifySecondFactor(ctx, user, input.code, user.mfaSecretEncrypted);

  if (result.status !== 'ok') {
    await releaseLoginChallenge(ctx.db, challengeHash, now);
    const outcome: LoginOutcome = result.status === 'replay' ? 'MFA_REPLAYED' : 'MFA_FAILED';
    await recordLoginAttempt(ctx.db, { emailHash, ipHash, outcome, at: now });
    await audit(ctx, {
      action: 'MFA_FAILED',
      actorUserId: user.id,
      actorEmail: user.email,
      entityType: 'admin_user',
      entityId: user.id,
      metadata: { reason: result.status },
      ipHash,
      userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
    });
    return { status: 'invalid_code' };
  }

  await recordAcceptedTotpCounter(ctx.db, user.id, result.counter);
  const session = await issueSession(ctx, user, input);
  await audit(ctx, {
    action: 'LOGIN_SUCCESS',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_session',
    entityId: session.sessionId,
    metadata: { mfa: true },
    ipHash,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return { status: 'authenticated', session };
}

/** Validates a session token and enforces absolute expiry, idle expiry and account status. */
export async function validateSession(
  options: AuthServiceOptions,
  token: string | null | undefined,
): Promise<SessionContext | null> {
  if (!token) return null;
  const ctx = resolveOptions(options);
  const now = ctx.now();
  const found = await findSessionWithUserByTokenHash(ctx.db, hashToken(token));
  if (!found) return null;

  if (found.revokedAt) return null;

  if (found.expiresAt.getTime() <= now.getTime()) {
    await revokeAdminSession(ctx.db, found.id, 'absolute_expiry', now);
    await audit(ctx, {
      action: 'SESSION_EXPIRED',
      actorUserId: found.userId,
      actorEmail: found.user.email,
      entityType: 'admin_session',
      entityId: found.id,
      metadata: { reason: 'absolute_expiry' },
    });
    return null;
  }

  if (found.idleExpiresAt.getTime() <= now.getTime()) {
    await revokeAdminSession(ctx.db, found.id, 'idle_timeout', now);
    await audit(ctx, {
      action: 'SESSION_EXPIRED',
      actorUserId: found.userId,
      actorEmail: found.user.email,
      entityType: 'admin_session',
      entityId: found.id,
      metadata: { reason: 'idle_timeout' },
    });
    return null;
  }

  if (found.user.status !== 'ACTIVE') {
    await revokeAdminSession(ctx.db, found.id, 'account_disabled', now);
    return null;
  }

  if (now.getTime() - found.lastSeenAt.getTime() >= SESSION_TOUCH_INTERVAL_SECONDS * 1000) {
    const idleExpiresAt = minutesFrom(now, ctx.policy.idleMinutes);
    await touchAdminSession(ctx.db, found.id, {
      lastSeenAt: now,
      idleExpiresAt: idleExpiresAt > found.expiresAt ? found.expiresAt : idleExpiresAt,
    });
  }

  return {
    sessionId: found.id,
    expiresAt: found.expiresAt,
    idleExpiresAt: found.idleExpiresAt,
    principal: new AdminPrincipal(found.user.id, found.user.email, found.user.role),
    mfaEnabled: found.user.mfaEnrolledAt !== null,
  };
}

export async function logout(
  options: AuthServiceOptions,
  input: { token: string | null | undefined } & AuthRequestMeta,
): Promise<void> {
  if (!input.token) return;
  const ctx = resolveOptions(options);
  const found = await findSessionWithUserByTokenHash(ctx.db, hashToken(input.token));
  if (!found || found.revokedAt) return;

  await revokeAdminSession(ctx.db, found.id, 'logout', ctx.now());
  await audit(ctx, {
    action: 'LOGOUT',
    actorUserId: found.userId,
    actorEmail: found.user.email,
    entityType: 'admin_session',
    entityId: found.id,
    ipHash: input.ipHash ?? null,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });
}

export type PasswordChangeResult =
  | { status: 'changed' }
  | { status: 'invalid_credentials' }
  | { status: 'weak_password'; problems: readonly string[] };

export async function changePassword(
  options: AuthServiceOptions,
  input: { token: string; currentPassword: string; newPassword: string } & AuthRequestMeta,
): Promise<PasswordChangeResult> {
  const ctx = resolveOptions(options);
  const session = await validateSession(options, input.token);
  if (!session) return { status: 'invalid_credentials' };

  const user = await findAdminUserById(ctx.db, session.principal.userId);
  if (!user) return { status: 'invalid_credentials' };

  const verified = await verifyUserPassword(ctx, user, input.currentPassword);
  if (!verified.valid) return { status: 'invalid_credentials' };

  const problems = checkPasswordPolicy(input.newPassword, { email: user.email });
  if (problems.length > 0) return { status: 'weak_password', problems };

  assertPasswordPolicy(input.newPassword, { email: user.email });
  await updateUserPassword(ctx, user, input.newPassword);

  const revoked = await revokeOtherAdminSessions(ctx.db, {
    userId: user.id,
    keepSessionId: session.sessionId,
    reason: 'password_changed',
    at: ctx.now(),
  });

  await audit(ctx, {
    action: 'PASSWORD_CHANGED',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    metadata: { revokedSessions: revoked },
    ipHash: input.ipHash ?? null,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return { status: 'changed' };
}

export type MfaEnrolmentStart =
  { status: 'ready'; secret: string; otpauthUri: string } | { status: 'already_enrolled' };

export async function beginMfaEnrolment(
  options: AuthServiceOptions,
  input: { token: string },
): Promise<MfaEnrolmentStart> {
  const ctx = resolveOptions(options);
  if (!ctx.encryptionKey) throw new SecurityNotConfiguredError('AUTH_ENCRYPTION_KEY');

  const session = await validateSession(options, input.token);
  if (!session) throw new SecurityError('Authentication required', 'authentication_required', 401);

  const user = await findAdminUserById(ctx.db, session.principal.userId);
  if (!user) throw new SecurityError('Authentication required', 'authentication_required', 401);
  if (user.mfaEnrolledAt) return { status: 'already_enrolled' };

  const secret = generateTotpSecret();
  await setAdminPendingMfa(ctx.db, user.id, encryptString(secret, ctx.encryptionKey));

  return {
    status: 'ready',
    secret,
    otpauthUri: buildOtpauthUri({ secret, accountName: user.email, issuer: ctx.issuer }),
  };
}

export type MfaEnrolmentResult =
  { status: 'enrolled' } | { status: 'invalid_code' } | { status: 'no_pending_enrolment' };

export async function confirmMfaEnrolment(
  options: AuthServiceOptions,
  input: { token: string; code: string } & AuthRequestMeta,
): Promise<MfaEnrolmentResult> {
  const ctx = resolveOptions(options);
  if (!ctx.encryptionKey) throw new SecurityNotConfiguredError('AUTH_ENCRYPTION_KEY');

  const session = await validateSession(options, input.token);
  if (!session) throw new SecurityError('Authentication required', 'authentication_required', 401);

  const user = await findAdminUserById(ctx.db, session.principal.userId);
  if (!user?.mfaPendingSecretEncrypted) return { status: 'no_pending_enrolment' };

  const verification = await verifySecondFactor(
    ctx,
    user,
    input.code,
    user.mfaPendingSecretEncrypted,
  );
  if (verification.status !== 'ok') {
    await audit(ctx, {
      action: 'MFA_FAILED',
      actorUserId: user.id,
      actorEmail: user.email,
      entityType: 'admin_user',
      entityId: user.id,
      metadata: { reason: `enrolment_${verification.status}` },
      ipHash: input.ipHash ?? null,
      userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
    });
    return { status: 'invalid_code' };
  }

  await activateAdminMfa(ctx.db, user.id, user.mfaPendingSecretEncrypted);
  await audit(ctx, {
    action: 'MFA_ENROLLED',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    ipHash: input.ipHash ?? null,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return { status: 'enrolled' };
}

export type MfaDisableResult =
  { status: 'disabled' } | { status: 'invalid_credentials' } | { status: 'not_enrolled' };

export async function disableMfa(
  options: AuthServiceOptions,
  input: { token: string; password: string } & AuthRequestMeta,
): Promise<MfaDisableResult> {
  const ctx = resolveOptions(options);
  const session = await validateSession(options, input.token);
  if (!session) return { status: 'invalid_credentials' };

  const user = await findAdminUserById(ctx.db, session.principal.userId);
  if (!user) return { status: 'invalid_credentials' };
  if (!user.mfaEnrolledAt) return { status: 'not_enrolled' };

  const verified = await verifyUserPassword(ctx, user, input.password);
  if (!verified.valid) return { status: 'invalid_credentials' };

  await updateAdminMfa(ctx.db, user.id, null);
  await audit(ctx, {
    action: 'MFA_DISABLED',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    ipHash: input.ipHash ?? null,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return { status: 'disabled' };
}

export interface RecoveryToken {
  token: string;
  expiresAt: Date;
  email: string;
}

/**
 * Mints a single-use recovery token (§114). Only the owner-run CLI calls this: there is no
 * anonymous "send me a link" endpoint, because no email provider is configured for admin mail.
 */
export async function issueRecoveryToken(
  options: AuthServiceOptions,
  input: { email: string },
): Promise<RecoveryToken | null> {
  const ctx = resolveOptions(options);
  const user = await findAdminUserByEmail(ctx.db, normalizeEmail(input.email));
  if (!user) return null;

  const token = createOpaqueToken();
  const expiresAt = minutesFrom(ctx.now(), ctx.policy.recoveryMinutes);

  await createRecoveryToken(ctx.db, {
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt,
  });
  await audit(ctx, {
    action: 'RECOVERY_TOKEN_ISSUED',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    metadata: { channel: 'cli', expiresAt: expiresAt.toISOString() },
  });

  return { token, expiresAt, email: user.email };
}

export type PasswordResetResult =
  | { status: 'reset' }
  | { status: 'invalid_token' }
  | { status: 'weak_password'; problems: readonly string[] };

export async function resetPasswordWithRecovery(
  options: AuthServiceOptions,
  input: { token: string; newPassword: string } & AuthRequestMeta,
): Promise<PasswordResetResult> {
  const ctx = resolveOptions(options);
  const now = ctx.now();
  const claimed = await consumeRecoveryToken(ctx.db, hashToken(input.token), now);
  if (!claimed) return { status: 'invalid_token' };

  const user = await findAdminUserById(ctx.db, claimed.userId);
  if (!user) return { status: 'invalid_token' };

  const problems = checkPasswordPolicy(input.newPassword, { email: user.email });
  if (problems.length > 0) return { status: 'weak_password', problems };

  await updateUserPassword(ctx, user, input.newPassword);

  const revoked = await revokeOtherAdminSessions(ctx.db, {
    userId: user.id,
    keepSessionId: '00000000-0000-0000-0000-000000000000',
    reason: 'password_reset',
    at: now,
  });

  await audit(ctx, {
    action: 'PASSWORD_RESET',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    metadata: { revokedSessions: revoked, channel: 'recovery_token' },
    ipHash: input.ipHash ?? null,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return { status: 'reset' };
}

export async function listSessions(
  options: AuthServiceOptions,
  input: { token: string },
): Promise<AdminSessionSummary[] | null> {
  const ctx = resolveOptions(options);
  const session = await validateSession(options, input.token);
  if (!session) return null;

  return listAdminSessions(ctx.db, {
    userId: session.principal.userId,
    currentSessionId: session.sessionId,
    now: ctx.now(),
  });
}

export interface SignInActivity {
  attempts: LoginAttemptSummary[];
  /** Failures across all sources in the last 24 hours; a spike is what an attack looks like. */
  failuresLastDay: number;
}

/**
 * Sign-in activity for the monitoring view (§34). Requires a valid session and returns only
 * what the attempt ledger keeps: outcomes, timestamps and hashed addresses.
 */
export async function signInActivity(
  options: AuthServiceOptions,
  input: { token: string; limit?: number },
): Promise<SignInActivity | null> {
  const ctx = resolveOptions(options);
  const session = await validateSession(options, input.token);
  if (!session) return null;

  const now = ctx.now();
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [attempts, failuresLastDay] = await Promise.all([
    listRecentLoginAttempts(ctx.db, { limit: input.limit ?? 20 }),
    countFailuresSince(ctx.db, since),
  ]);

  return { attempts, failuresLastDay };
}

export async function revokeOtherSessions(
  options: AuthServiceOptions,
  input: { token: string } & AuthRequestMeta,
): Promise<number> {
  const ctx = resolveOptions(options);
  const session = await validateSession(options, input.token);
  if (!session) return 0;

  const revoked = await revokeOtherAdminSessions(ctx.db, {
    userId: session.principal.userId,
    keepSessionId: session.sessionId,
    reason: 'manual_revocation',
    at: ctx.now(),
  });

  await audit(ctx, {
    action: 'SESSION_REVOKED',
    actorUserId: session.principal.userId,
    actorEmail: session.principal.email,
    entityType: 'admin_user',
    entityId: session.principal.userId,
    metadata: { revokedSessions: revoked, reason: 'manual_revocation' },
    ipHash: input.ipHash ?? null,
    userAgent: truncate(input.userAgent, USER_AGENT_LIMIT),
  });

  return revoked;
}

/**
 * Legacy local bootstrap used only by tests and pre-Supabase accounts. The owner-run CLI uses
 * createSupabaseAdminUser instead and never connects to PostgreSQL during creation.
 */
export async function createSuperAdmin(
  options: AuthServiceOptions,
  input: { email: string; password: string },
): Promise<{ id: string; email: string }> {
  const ctx = resolveOptions(options);
  const email = normalizeEmail(input.email);
  assertPasswordPolicy(input.password, { email });

  const user = await createAdminUser(ctx.db, {
    email,
    passwordHash: await hashPassword(input.password),
    role: 'SUPER_ADMIN',
  });

  await audit(ctx, {
    action: 'ADMIN_USER_CREATED',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    metadata: { role: user.role, channel: 'cli' },
  });

  return { id: user.id, email: user.email };
}

/** Clears a lost second factor. Only the owner-run CLI calls this, and it is audited. */
export async function resetMfaForUser(
  options: AuthServiceOptions,
  input: { email: string },
): Promise<boolean> {
  const ctx = resolveOptions(options);
  const user = await findAdminUserByEmail(ctx.db, normalizeEmail(input.email));
  if (!user) return false;

  await updateAdminMfa(ctx.db, user.id, null);
  await revokeOtherAdminSessions(ctx.db, {
    userId: user.id,
    keepSessionId: '00000000-0000-0000-0000-000000000000',
    reason: 'mfa_reset',
    at: ctx.now(),
  });
  await audit(ctx, {
    action: 'MFA_DISABLED',
    actorUserId: user.id,
    actorEmail: user.email,
    entityType: 'admin_user',
    entityId: user.id,
    metadata: { channel: 'cli', reason: 'lost_second_factor' },
  });

  return true;
}
