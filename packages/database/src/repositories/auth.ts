import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';

/**
 * Data access for administrative identity (§34): accounts, sessions, second-factor challenges,
 * the login-attempt ledger and recovery tokens. Only hashes and encrypted secrets are stored.
 */
export type AdminRole = 'SUPER_ADMIN';
export type AdminStatus = 'ACTIVE' | 'DISABLED';
export type LoginOutcome =
  | 'SUCCESS'
  | 'BAD_PASSWORD'
  | 'UNKNOWN_EMAIL'
  | 'MFA_REQUIRED'
  | 'MFA_FAILED'
  | 'MFA_REPLAYED'
  | 'LOCKED'
  | 'RATE_LIMITED';

export interface AdminUserRecord {
  id: string;
  email: string;
  /** Null once the row is authenticated by Supabase Auth. */
  passwordHash: string | null;
  /** Supabase Auth UUID; null for a legacy local account. */
  authUserId: string | null;
  role: AdminRole;
  status: AdminStatus;
  mfaSecretEncrypted: string | null;
  mfaEnrolledAt: Date | null;
  mfaPendingSecretEncrypted: string | null;
  lastTotpCounter: number | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface AdminUserRow extends QueryResultRow {
  id: string;
  email: string;
  passwordHash: string | null;
  authUserId: string | null;
  role: AdminRole;
  status: AdminStatus;
  mfaSecretEncrypted: string | null;
  mfaEnrolledAt: Date | null;
  mfaPendingSecretEncrypted: string | null;
  lastTotpCounter: string | number | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ADMIN_COLUMNS = `
  id,
  email,
  password_hash as "passwordHash",
  auth_user_id as "authUserId",
  role,
  status,
  mfa_secret_encrypted as "mfaSecretEncrypted",
  mfa_enrolled_at as "mfaEnrolledAt",
  mfa_pending_secret_encrypted as "mfaPendingSecretEncrypted",
  last_totp_counter as "lastTotpCounter",
  failed_login_count as "failedLoginCount",
  locked_until as "lockedUntil",
  last_login_at as "lastLoginAt",
  password_changed_at as "passwordChangedAt",
  created_at as "createdAt",
  updated_at as "updatedAt"
`;

function toAdminUser(row: AdminUserRow): AdminUserRecord {
  return {
    ...row,
    lastTotpCounter: row.lastTotpCounter === null ? null : Number(row.lastTotpCounter),
  };
}

export async function findAdminUserByEmail(
  db: SqlExecutor,
  email: string,
): Promise<AdminUserRecord | null> {
  const result = await db.query<AdminUserRow>(
    `select ${ADMIN_COLUMNS} from admin_user where email = $1`,
    [email.trim().toLowerCase()],
  );
  const row = result.rows[0];
  return row ? toAdminUser(row) : null;
}

export async function findAdminUserById(
  db: SqlExecutor,
  id: string,
): Promise<AdminUserRecord | null> {
  const result = await db.query<AdminUserRow>(
    `select ${ADMIN_COLUMNS} from admin_user where id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? toAdminUser(row) : null;
}

export async function createAdminUser(
  db: SqlExecutor,
  input: {
    email: string;
    passwordHash?: string | null;
    authUserId?: string | null;
    role?: AdminRole;
  },
): Promise<AdminUserRecord> {
  const result = await db.query<AdminUserRow>(
    `insert into admin_user (email, password_hash, auth_user_id, role)
     values ($1, $2, $3, $4)
     returning ${ADMIN_COLUMNS}`,
    [
      input.email.trim().toLowerCase(),
      input.passwordHash ?? null,
      input.authUserId ?? null,
      input.role ?? 'SUPER_ADMIN',
    ],
  );

  const row = result.rows[0];
  if (!row) throw new Error('Creating the administrative account returned no row');
  return toAdminUser(row);
}

export async function countAdminUsers(db: SqlExecutor): Promise<number> {
  const result = await db.query<{ count: number }>('select count(*)::int as count from admin_user');
  return result.rows[0]?.count ?? 0;
}

export async function updateAdminPassword(
  db: SqlExecutor,
  id: string,
  passwordHash: string,
  options: { resetMfa?: boolean } = {},
): Promise<void> {
  await db.query(
    `update admin_user
        set password_hash = $2,
            password_changed_at = now(),
            failed_login_count = 0,
            locked_until = null,
            mfa_secret_encrypted = case when $3 then null else mfa_secret_encrypted end,
            mfa_enrolled_at = case when $3 then null else mfa_enrolled_at end,
            mfa_pending_secret_encrypted = case when $3 then null else mfa_pending_secret_encrypted end,
            last_totp_counter = case when $3 then null else last_totp_counter end
      where id = $1`,
    [id, passwordHash, options.resetMfa ?? false],
  );
}

/** Records a password change made in Supabase Auth without writing a local hash. */
export async function recordAuthPasswordChange(db: SqlExecutor, id: string): Promise<void> {
  await db.query(
    `update admin_user
        set password_hash = null,
            password_changed_at = now(),
            failed_login_count = 0,
            locked_until = null
      where id = $1`,
    [id],
  );
}

export async function updateAdminMfa(
  db: SqlExecutor,
  id: string,
  secretEncrypted: string | null,
): Promise<void> {
  await db.query(
    `update admin_user
        set mfa_secret_encrypted = $2::text,
            mfa_enrolled_at = case when $2::text is null then null else now() end,
            mfa_pending_secret_encrypted = null,
            last_totp_counter = case when $2::text is null then null else last_totp_counter end
      where id = $1`,
    [id, secretEncrypted],
  );
}

/** Stores (or clears) the secret generated during enrolment, before a code is confirmed. */
export async function setAdminPendingMfa(
  db: SqlExecutor,
  id: string,
  secretEncrypted: string | null,
): Promise<void> {
  await db.query('update admin_user set mfa_pending_secret_encrypted = $2 where id = $1', [
    id,
    secretEncrypted,
  ]);
}

/** Promotes the pending secret to the active second factor after a code verifies.
 *
 *  The used counter stays at null: the code that confirmed enrolment has not authenticated anyone,
 *  and a strict single-use rule here would refuse that same code when the owner signs in seconds
 *  later, while their authenticator is still showing it.
 */
export async function activateAdminMfa(
  db: SqlExecutor,
  id: string,
  secretEncrypted: string,
): Promise<void> {
  await db.query(
    `update admin_user
        set mfa_secret_encrypted = $2,
            mfa_enrolled_at = now(),
            mfa_pending_secret_encrypted = null,
            last_totp_counter = null
      where id = $1`,
    [id, secretEncrypted],
  );
}

export async function recordAcceptedTotpCounter(
  db: SqlExecutor,
  id: string,
  counter: number,
): Promise<void> {
  await db.query('update admin_user set last_totp_counter = $2 where id = $1', [id, counter]);
}

export async function recordLoginSuccess(db: SqlExecutor, id: string, at: Date): Promise<void> {
  await db.query(
    `update admin_user
        set failed_login_count = 0, locked_until = null, last_login_at = $2
      where id = $1`,
    [id, at],
  );
}

export async function recordLoginFailure(
  db: SqlExecutor,
  id: string,
  input: { failedLoginCount: number; lockedUntil: Date | null },
): Promise<void> {
  await db.query('update admin_user set failed_login_count = $2, locked_until = $3 where id = $1', [
    id,
    input.failedLoginCount,
    input.lockedUntil,
  ]);
}

export async function setAdminStatus(
  db: SqlExecutor,
  id: string,
  status: AdminStatus,
): Promise<void> {
  await db.query('update admin_user set status = $2 where id = $1', [id, status]);
}

export interface AdminSessionRecord {
  id: string;
  userId: string;
  createdAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  ipHash: string | null;
  userAgent: string | null;
}

export interface AdminSessionWithUser extends AdminSessionRecord {
  user: AdminUserRecord;
}

interface AdminSessionRow extends QueryResultRow, AdminUserRow {
  sessionId: string;
  userId: string;
  createdAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  ipHash: string | null;
  userAgent: string | null;
}

export async function createAdminSession(
  db: SqlExecutor,
  input: {
    userId: string;
    tokenHash: string;
    idleExpiresAt: Date;
    expiresAt: Date;
    ipHash?: string | null;
    userAgent?: string | null;
    /** App clock, so session age never depends on the database server's clock. */
    now?: Date;
  },
): Promise<AdminSessionRecord> {
  const result = await db.query<AdminSessionRow>(
    `insert into admin_session
       (user_id, token_hash, idle_expires_at, expires_at, ip_hash, user_agent, created_at, last_seen_at)
     values ($1, $2, $3, $4, $5, $6, coalesce($7::timestamptz, now()), coalesce($7::timestamptz, now()))
     returning id as "sessionId", user_id as "userId", created_at as "createdAt",
               last_seen_at as "lastSeenAt", idle_expires_at as "idleExpiresAt",
               expires_at as "expiresAt", revoked_at as "revokedAt",
               revoked_reason as "revokedReason", ip_hash as "ipHash", user_agent as "userAgent"`,
    [
      input.userId,
      input.tokenHash,
      input.idleExpiresAt,
      input.expiresAt,
      input.ipHash ?? null,
      input.userAgent?.slice(0, 400) ?? null,
      input.now ?? null,
    ],
  );

  const row = result.rows[0];
  if (!row) throw new Error('Creating the administrative session returned no row');
  return {
    id: row.sessionId,
    userId: row.userId,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    idleExpiresAt: row.idleExpiresAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    revokedReason: row.revokedReason,
    ipHash: row.ipHash,
    userAgent: row.userAgent,
  };
}

/** Loads a session together with its account in one round trip (§47). */
export async function findSessionWithUserByTokenHash(
  db: SqlExecutor,
  tokenHash: string,
): Promise<AdminSessionWithUser | null> {
  const result = await db.query<AdminSessionRow>(
    `select
        s.id as "sessionId",
        s.user_id as "userId",
        s.created_at as "createdAt",
        s.last_seen_at as "lastSeenAt",
        s.idle_expires_at as "idleExpiresAt",
        s.expires_at as "expiresAt",
        s.revoked_at as "revokedAt",
        s.revoked_reason as "revokedReason",
        s.ip_hash as "ipHash",
        s.user_agent as "userAgent",
        u.id, u.email, u.password_hash as "passwordHash", u.auth_user_id as "authUserId", u.role, u.status,
        u.mfa_secret_encrypted as "mfaSecretEncrypted",
        u.mfa_enrolled_at as "mfaEnrolledAt",
        u.mfa_pending_secret_encrypted as "mfaPendingSecretEncrypted",
        u.last_totp_counter as "lastTotpCounter",
        u.failed_login_count as "failedLoginCount",
        u.locked_until as "lockedUntil",
        u.last_login_at as "lastLoginAt",
        u.password_changed_at as "passwordChangedAt",
        u.created_at as "userCreatedAt",
        u.updated_at as "updatedAt"
      from admin_session s
      join admin_user u on u.id = s.user_id
     where s.token_hash = $1`,
    [tokenHash],
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: row.sessionId,
    userId: row.userId,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    idleExpiresAt: row.idleExpiresAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    revokedReason: row.revokedReason,
    ipHash: row.ipHash,
    userAgent: row.userAgent,
    user: {
      id: row.userId,
      email: row.email,
      passwordHash: row.passwordHash,
      authUserId: row.authUserId,
      role: row.role,
      status: row.status,
      mfaSecretEncrypted: row.mfaSecretEncrypted,
      mfaEnrolledAt: row.mfaEnrolledAt,
      mfaPendingSecretEncrypted: row.mfaPendingSecretEncrypted,
      lastTotpCounter: row.lastTotpCounter === null ? null : Number(row.lastTotpCounter),
      failedLoginCount: row.failedLoginCount,
      lockedUntil: row.lockedUntil,
      lastLoginAt: row.lastLoginAt,
      passwordChangedAt: row.passwordChangedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  };
}

export async function touchAdminSession(
  db: SqlExecutor,
  id: string,
  input: { lastSeenAt: Date; idleExpiresAt: Date },
): Promise<void> {
  await db.query('update admin_session set last_seen_at = $2, idle_expires_at = $3 where id = $1', [
    id,
    input.lastSeenAt,
    input.idleExpiresAt,
  ]);
}

export async function revokeAdminSession(
  db: SqlExecutor,
  id: string,
  reason: string,
  at: Date = new Date(),
): Promise<void> {
  await db.query(
    `update admin_session set revoked_at = $2, revoked_reason = $3
      where id = $1 and revoked_at is null`,
    [id, at, reason],
  );
}

export async function revokeOtherAdminSessions(
  db: SqlExecutor,
  input: { userId: string; keepSessionId: string; reason: string; at?: Date },
): Promise<number> {
  const result = await db.query(
    `update admin_session
        set revoked_at = $3, revoked_reason = $4
      where user_id = $1 and id <> $2 and revoked_at is null`,
    [input.userId, input.keepSessionId, input.at ?? new Date(), input.reason],
  );
  return result.rowCount ?? 0;
}

export interface AdminSessionSummary {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  ipHash: string | null;
  userAgent: string | null;
  current: boolean;
}

export async function listAdminSessions(
  db: SqlExecutor,
  input: { userId: string; currentSessionId: string; now: Date },
): Promise<AdminSessionSummary[]> {
  const result = await db.query<{
    id: string;
    createdAt: Date;
    lastSeenAt: Date;
    expiresAt: Date;
    ipHash: string | null;
    userAgent: string | null;
  }>(
    `select id, created_at as "createdAt", last_seen_at as "lastSeenAt", expires_at as "expiresAt",
            ip_hash as "ipHash", user_agent as "userAgent"
       from admin_session
      where user_id = $1 and revoked_at is null and expires_at > $2 and idle_expires_at > $2
      order by last_seen_at desc`,
    [input.userId, input.now],
  );

  return result.rows.map((row) => ({ ...row, current: row.id === input.currentSessionId }));
}

export async function createLoginChallenge(
  db: SqlExecutor,
  input: { userId: string; tokenHash: string; expiresAt: Date },
): Promise<void> {
  await db.query(
    `insert into admin_login_challenge (user_id, token_hash, expires_at) values ($1, $2, $3)`,
    [input.userId, input.tokenHash, input.expiresAt],
  );
}

/** Marks the challenge used and returns its owner, or null when it is unknown, used or expired. */
export async function consumeLoginChallenge(
  db: SqlExecutor,
  tokenHash: string,
  at: Date,
): Promise<{ userId: string } | null> {
  const result = await db.query<{ userId: string }>(
    `update admin_login_challenge
        set used_at = $2
      where token_hash = $1 and used_at is null and expires_at > $2
      returning user_id as "userId"`,
    [tokenHash, at],
  );
  return result.rows[0] ?? null;
}

/**
 * Returns an unexpired challenge after a rejected code, so a typo does not force the password step
 * again. Only the claim this request made is released, so a challenge that another request already
 * completed — or one that expired meanwhile — stays closed.
 */
export async function releaseLoginChallenge(
  db: SqlExecutor,
  tokenHash: string,
  claimedAt: Date,
): Promise<boolean> {
  const result = await db.query(
    `update admin_login_challenge
        set used_at = null
      where token_hash = $1 and used_at = $2 and expires_at > $2`,
    [tokenHash, claimedAt],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function recordLoginAttempt(
  db: SqlExecutor,
  input: { emailHash: string; ipHash: string | null; outcome: LoginOutcome; at?: Date },
): Promise<void> {
  await db.query(
    `insert into admin_login_attempt (email_hash, ip_hash, outcome, created_at)
     values ($1, $2, $3, coalesce($4::timestamptz, now()))`,
    [input.emailHash, input.ipHash, input.outcome, input.at ?? null],
  );
}

const FAILURE_OUTCOMES: LoginOutcome[] = [
  'BAD_PASSWORD',
  'UNKNOWN_EMAIL',
  'MFA_FAILED',
  'MFA_REPLAYED',
];

export async function countLoginFailures(
  db: SqlExecutor,
  input: { emailHash: string; ipHash: string | null; since: Date },
): Promise<{ emailFailures: number; ipFailures: number }> {
  const result = await db.query<{ emailFailures: number; ipFailures: number }>(
    `select
        count(*) filter (where email_hash = $1)::int as "emailFailures",
        count(*) filter (where ip_hash is not null and ip_hash = $2)::int as "ipFailures"
       from admin_login_attempt
      where created_at >= $3 and outcome = any($4::login_outcome[])`,
    [input.emailHash, input.ipHash, input.since, FAILURE_OUTCOMES],
  );

  return result.rows[0] ?? { emailFailures: 0, ipFailures: 0 };
}

export interface LoginAttemptSummary {
  outcome: LoginOutcome;
  ipHash: string | null;
  createdAt: Date;
}

/**
 * Sign-in activity for the monitoring view (§34). The ledger only ever holds hashes, so this
 * returns nothing that identifies a person or an address in clear.
 */
export async function listRecentLoginAttempts(
  db: SqlExecutor,
  input: { limit: number },
): Promise<LoginAttemptSummary[]> {
  const result = await db.query<LoginAttemptSummary>(
    `select outcome, ip_hash as "ipHash", created_at as "createdAt"
       from admin_login_attempt
      order by created_at desc
      limit $1`,
    [Math.min(Math.max(input.limit, 1), 200)],
  );
  return result.rows;
}

/** Failed attempts from every source since `since`, the signal a spike would show (§34). */
export async function countFailuresSince(db: SqlExecutor, since: Date): Promise<number> {
  const result = await db.query<{ failures: number }>(
    `select count(*)::int as failures
       from admin_login_attempt
      where created_at >= $1 and outcome = any($2::login_outcome[])`,
    [since, FAILURE_OUTCOMES],
  );
  return result.rows[0]?.failures ?? 0;
}

export async function createRecoveryToken(
  db: SqlExecutor,
  input: { userId: string; tokenHash: string; expiresAt: Date },
): Promise<void> {
  await db.query(
    `insert into admin_recovery_token (user_id, token_hash, expires_at) values ($1, $2, $3)`,
    [input.userId, input.tokenHash, input.expiresAt],
  );
}

export async function consumeRecoveryToken(
  db: SqlExecutor,
  tokenHash: string,
  at: Date,
): Promise<{ userId: string } | null> {
  const result = await db.query<{ userId: string }>(
    `update admin_recovery_token
        set used_at = $2
      where token_hash = $1 and used_at is null and expires_at > $2
      returning user_id as "userId"`,
    [tokenHash, at],
  );
  return result.rows[0] ?? null;
}

export async function deleteExpiredRecoveryTokens(db: SqlExecutor, at: Date): Promise<number> {
  const result = await db.query('delete from admin_recovery_token where expires_at <= $1', [at]);
  return result.rowCount ?? 0;
}
