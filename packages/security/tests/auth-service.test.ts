import { randomBytes } from 'node:crypto';
import { countAuditEntries, listAuditEntries, recordAudit } from '@portfolio/database';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuthServiceOptions } from '../src/auth/service';
import * as auth from '../src/auth/service';
import { totpCode } from '../src/totp';
import { testPool, truncateAll } from '../../database/tests/helpers';

const EMAIL = 'admin@example.com';
const PASSWORD = 'a-long-passphrase-for-2026';
const NEW_PASSWORD = 'an-even-longer-passphrase-2027x';
const KEY = randomBytes(32);
const START = new Date('2026-12-27T09:00:00Z');

let pool: Pool;
let clock: Date;

const now = (): Date => new Date(clock);

function options(overrides: Partial<AuthServiceOptions> = {}): AuthServiceOptions {
  return {
    db: pool,
    encryptionKey: KEY,
    now,
    policy: { absoluteMinutes: 60, idleMinutes: 10, challengeMinutes: 5, recoveryMinutes: 30 },
    ...overrides,
  };
}

const advance = (minutes: number): void => {
  clock = new Date(clock.getTime() + minutes * 60_000);
};

const actions = async (): Promise<string[]> =>
  (await listAuditEntries(pool, { limit: 200 })).map((entry) => entry.action);

beforeAll(() => {
  pool = testPool();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
  clock = new Date(START);
  await auth.createSuperAdmin(options(), { email: EMAIL, password: PASSWORD });
});

describe('password login', () => {
  it('issues a server-side session that validates, and stores only the token hash', async () => {
    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(result.status).toBe('authenticated');
    if (result.status !== 'authenticated') return;

    expect(result.session.token).toHaveLength(43);
    expect(result.session.user.email).toBe(EMAIL);
    expect(result.session.user.mfaEnabled).toBe(false);

    const context = await auth.validateSession(options(), result.session.token);
    expect(context?.principal.email).toBe(EMAIL);
    expect(context?.principal.role).toBe('SUPER_ADMIN');
    expect(context?.expiresAt.getTime()).toBe(clock.getTime() + 60 * 60_000);

    const stored = await pool.query('select token_hash from admin_session');
    expect(stored.rows[0]?.token_hash).not.toBe(result.session.token);
    expect(stored.rows[0]?.token_hash).toHaveLength(64);

    expect(await actions()).toContain('LOGIN_SUCCESS');
  });

  it('rejects a wrong password, counts the attempt and records it', async () => {
    const result = await auth.loginWithPassword(options(), {
      email: EMAIL,
      password: 'wrong-but-long-passphrase',
    });
    expect(result).toEqual({ status: 'invalid_credentials' });

    const attempts = await pool.query('select outcome from admin_login_attempt');
    expect(attempts.rows.map((row) => row.outcome)).toEqual(['BAD_PASSWORD']);
    expect(await actions()).toContain('LOGIN_FAILED');

    const user = await pool.query('select failed_login_count from admin_user');
    expect(user.rows[0]?.failed_login_count).toBe(1);
  });

  it('answers an unknown email exactly like a wrong password', async () => {
    const result = await auth.loginWithPassword(options(), {
      email: 'nobody@example.com',
      password: PASSWORD,
    });
    expect(result).toEqual({ status: 'invalid_credentials' });
    const attempts = await pool.query('select outcome from admin_login_attempt');
    expect(attempts.rows.map((row) => row.outcome)).toEqual(['UNKNOWN_EMAIL']);
  });

  it('rate limits after five failures and refuses before touching the password', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await auth.loginWithPassword(options(), {
        email: EMAIL,
        password: 'wrong-but-long-passphrase',
      });
    }

    const blocked = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(blocked).toEqual({ status: 'rate_limited', retryAfterSeconds: 15 * 60 });
    expect(await actions()).toContain('LOGIN_BLOCKED');
  });

  it('locks the account after repeated failures across windows', async () => {
    for (let window = 0; window < 2; window += 1) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await auth.loginWithPassword(options(), {
          email: EMAIL,
          password: 'wrong-but-long-passphrase',
        });
      }
      if (window === 0) advance(16);
    }

    const stored = await pool.query('select locked_until, failed_login_count from admin_user');
    expect(stored.rows[0]?.locked_until).not.toBeNull();
    expect(stored.rows[0]?.failed_login_count).toBe(0);

    // Clearing the window failures isolates the lock itself from the rate limit.
    await pool.query('truncate admin_login_attempt');
    const locked = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(locked).toMatchObject({ status: 'locked' });
  });

  it('refuses a disabled account', async () => {
    await pool.query("update admin_user set status = 'DISABLED'");
    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(result).toEqual({ status: 'disabled' });
  });
});

describe('session lifetime', () => {
  it('expires at the absolute limit', async () => {
    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (result.status !== 'authenticated') throw new Error('login failed');

    advance(61);
    expect(await auth.validateSession(options(), result.session.token)).toBeNull();
    expect(await actions()).toContain('SESSION_EXPIRED');

    const row = await pool.query('select revoked_reason from admin_session');
    expect(row.rows[0]?.revoked_reason).toBe('absolute_expiry');
  });

  it('expires after the idle limit even before the absolute limit', async () => {
    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (result.status !== 'authenticated') throw new Error('login failed');

    advance(11);
    expect(await auth.validateSession(options(), result.session.token)).toBeNull();
    const row = await pool.query('select revoked_reason from admin_session');
    expect(row.rows[0]?.revoked_reason).toBe('idle_timeout');
  });

  it('keeps the session alive when it is used inside the idle window', async () => {
    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (result.status !== 'authenticated') throw new Error('login failed');

    advance(9);
    expect(await auth.validateSession(options(), result.session.token)).not.toBeNull();
    advance(9);
    expect(await auth.validateSession(options(), result.session.token)).not.toBeNull();
  });

  it('invalidates the session on logout', async () => {
    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (result.status !== 'authenticated') throw new Error('login failed');

    await auth.logout(options(), { token: result.session.token });
    expect(await auth.validateSession(options(), result.session.token)).toBeNull();
    expect(await actions()).toContain('LOGOUT');
  });

  it('treats a forged token as unauthenticated', async () => {
    expect(await auth.validateSession(options(), 'not-a-real-token')).toBeNull();
    expect(await auth.validateSession(options(), null)).toBeNull();
  });
});

describe('second factor', () => {
  async function enrol(): Promise<string> {
    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'authenticated') throw new Error('login failed');

    const start = await auth.beginMfaEnrolment(options(), { token: login.session.token });
    if (start.status !== 'ready') throw new Error('enrolment did not start');

    const code = totpCode(start.secret, Math.floor(clock.getTime() / 1000));
    const confirmed = await auth.confirmMfaEnrolment(options(), {
      token: login.session.token,
      code,
    });
    expect(confirmed).toEqual({ status: 'enrolled' });

    const stored = await pool.query('select mfa_secret_encrypted, mfa_enrolled_at from admin_user');
    expect(stored.rows[0]?.mfa_secret_encrypted).not.toContain(start.secret);
    expect(stored.rows[0]?.mfa_enrolled_at).not.toBeNull();

    return start.secret;
  }

  it('requires a code after a correct password and issues the session only then', async () => {
    const secret = await enrol();
    expect(await actions()).toContain('MFA_ENROLLED');

    advance(1);
    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(login.status).toBe('mfa_required');
    if (login.status !== 'mfa_required') return;

    const wrong = await auth.completeMfaChallenge(options(), {
      challengeToken: login.challengeToken,
      code: '000000',
    });
    expect(wrong).toEqual({ status: 'invalid_code' });
    expect(await actions()).toContain('MFA_FAILED');

    const second = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (second.status !== 'mfa_required') throw new Error('expected a challenge');

    const code = totpCode(secret, Math.floor(clock.getTime() / 1000));
    const done = await auth.completeMfaChallenge(options(), {
      challengeToken: second.challengeToken,
      code,
    });
    expect(done.status).toBe('authenticated');
    if (done.status !== 'authenticated') return;

    expect(await auth.validateSession(options(), done.session.token)).not.toBeNull();
  });

  it('refuses a challenge token a second time and refuses a replayed code', async () => {
    const secret = await enrol();
    advance(1);

    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'mfa_required') throw new Error('expected a challenge');
    const code = totpCode(secret, Math.floor(clock.getTime() / 1000));

    const first = await auth.completeMfaChallenge(options(), {
      challengeToken: login.challengeToken,
      code,
    });
    expect(first.status).toBe('authenticated');

    expect(
      await auth.completeMfaChallenge(options(), { challengeToken: login.challengeToken, code }),
    ).toEqual({ status: 'invalid_challenge' });

    const second = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (second.status !== 'mfa_required') throw new Error('expected a challenge');
    expect(
      await auth.completeMfaChallenge(options(), { challengeToken: second.challengeToken, code }),
    ).toEqual({ status: 'invalid_code' });
    expect(await actions()).toContain('MFA_FAILED');
  });

  it('fails closed when the encryption key is missing', async () => {
    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'authenticated') throw new Error('login failed');

    await expect(
      auth.beginMfaEnrolment(options({ encryptionKey: null }), { token: login.session.token }),
    ).rejects.toThrow(/not configured/);
  });

  it('can be reset by the owner-run CLI path', async () => {
    await enrol();
    expect(await auth.resetMfaForUser(options(), { email: EMAIL })).toBe(true);

    const afterReset = await auth.loginWithPassword(options(), {
      email: EMAIL,
      password: PASSWORD,
    });
    expect(afterReset.status).toBe('authenticated');
    expect(await actions()).toContain('MFA_DISABLED');
  });

  it('can be disabled with the password by the owner', async () => {
    const secret = await enrol();
    advance(31);

    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'mfa_required') throw new Error('expected a challenge');

    const code = totpCode(secret, Math.floor(clock.getTime() / 1000));
    const done = await auth.completeMfaChallenge(options(), {
      challengeToken: login.challengeToken,
      code,
    });
    if (done.status !== 'authenticated') throw new Error('second factor failed');

    expect(
      await auth.disableMfa(options(), {
        token: done.session.token,
        password: 'wrong-passphrase-1234',
      }),
    ).toEqual({ status: 'invalid_credentials' });

    expect(
      await auth.disableMfa(options(), { token: done.session.token, password: PASSWORD }),
    ).toEqual({ status: 'disabled' });
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD })).status,
    ).toBe('authenticated');
  });

  it('accepts the enrolment code for a sign-in in the same window', async () => {
    const secret = await enrol();

    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'mfa_required') throw new Error('expected a challenge');

    const code = totpCode(secret, Math.floor(clock.getTime() / 1000));
    const done = await auth.completeMfaChallenge(options(), {
      challengeToken: login.challengeToken,
      code,
    });

    expect(done.status).toBe('authenticated');
  });

  it('keeps the challenge usable after a rejected code', async () => {
    const secret = await enrol();
    advance(1);

    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'mfa_required') throw new Error('expected a challenge');

    expect(
      await auth.completeMfaChallenge(options(), {
        challengeToken: login.challengeToken,
        code: '000000',
      }),
    ).toEqual({ status: 'invalid_code' });

    const code = totpCode(secret, Math.floor(clock.getTime() / 1000));
    const done = await auth.completeMfaChallenge(options(), {
      challengeToken: login.challengeToken,
      code,
    });

    expect(done.status).toBe('authenticated');
  });

  it('throttles repeated code failures and still keeps the account closed', async () => {
    await enrol();
    advance(1);

    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'mfa_required') throw new Error('expected a challenge');

    const attempts: string[] = [];
    for (let index = 0; index < 6; index += 1) {
      const result = await auth.completeMfaChallenge(options(), {
        challengeToken: login.challengeToken,
        code: '000000',
      });
      attempts.push(result.status);
    }

    expect(attempts.slice(0, 5)).toEqual(Array.from({ length: 5 }, () => 'invalid_code'));
    expect(attempts[5]).toBe('rate_limited');
  });

  it('accepts a code from the previous step but not from far outside the window', async () => {
    const secret = await enrol();
    advance(1);

    const previousStep = totpCode(secret, Math.floor(clock.getTime() / 1000) - 30);

    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'mfa_required') throw new Error('expected a challenge');

    const done = await auth.completeMfaChallenge(options(), {
      challengeToken: login.challengeToken,
      code: previousStep,
    });
    expect(done.status).toBe('authenticated');

    advance(1);
    const stale = totpCode(secret, Math.floor(clock.getTime() / 1000) - 90);
    const next = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (next.status !== 'mfa_required') throw new Error('expected a challenge');

    expect(
      await auth.completeMfaChallenge(options(), { challengeToken: next.challengeToken, code: stale }),
    ).toEqual({ status: 'invalid_code' });
  });
});

describe('password change and recovery', () => {
  it('changes the password and revokes the other sessions', async () => {
    const first = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    const second = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (first.status !== 'authenticated' || second.status !== 'authenticated') {
      throw new Error('login failed');
    }

    expect(
      await auth.changePassword(options(), {
        token: first.session.token,
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ status: 'changed' });

    expect(await auth.validateSession(options(), second.session.token)).toBeNull();
    expect(await auth.validateSession(options(), first.session.token)).not.toBeNull();

    expect(await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD })).toEqual({
      status: 'invalid_credentials',
    });
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: NEW_PASSWORD })).status,
    ).toBe('authenticated');
    expect(await actions()).toContain('PASSWORD_CHANGED');
  });

  it('refuses a password change without the current password or with a weak one', async () => {
    const session = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (session.status !== 'authenticated') throw new Error('login failed');

    expect(
      await auth.changePassword(options(), {
        token: session.session.token,
        currentPassword: 'not-the-password',
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ status: 'invalid_credentials' });

    const weak = await auth.changePassword(options(), {
      token: session.session.token,
      currentPassword: PASSWORD,
      newPassword: 'short',
    });
    expect(weak.status).toBe('weak_password');
  });

  it('recovers the account with a single-use token minted by the CLI path', async () => {
    const issued = await auth.issueRecoveryToken(options(), { email: EMAIL });
    expect(issued?.token).toHaveLength(43);

    const reset = await auth.resetPasswordWithRecovery(options(), {
      token: issued!.token,
      newPassword: NEW_PASSWORD,
    });
    expect(reset).toEqual({ status: 'reset' });

    expect(
      await auth.resetPasswordWithRecovery(options(), {
        token: issued!.token,
        newPassword: 'another-long-passphrase',
      }),
    ).toEqual({ status: 'invalid_token' });

    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: NEW_PASSWORD })).status,
    ).toBe('authenticated');
    expect(await actions()).toEqual(
      expect.arrayContaining(['RECOVERY_TOKEN_ISSUED', 'PASSWORD_RESET']),
    );
  });

  it('refuses an expired recovery token', async () => {
    const issued = await auth.issueRecoveryToken(options(), { email: EMAIL });
    advance(31);
    expect(
      await auth.resetPasswordWithRecovery(options(), {
        token: issued!.token,
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ status: 'invalid_token' });
  });

  it('returns nothing for an unknown account', async () => {
    expect(await auth.issueRecoveryToken(options(), { email: 'nobody@example.com' })).toBeNull();
  });
});

describe('sign-in monitoring', () => {
  it('summarizes recent attempts as outcomes and hashes, and counts the failures', async () => {
    await auth.loginWithPassword(options(), { email: EMAIL, password: 'wrong-passphrase-000' });
    advance(1);
    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(login.status).toBe('authenticated');
    if (login.status !== 'authenticated') return;

    const activity = await auth.signInActivity(options(), {
      token: login.session.token,
      limit: 10,
    });
    expect(activity).not.toBeNull();
    if (!activity) return;

    expect(activity.attempts.map((attempt) => attempt.outcome)).toEqual([
      'SUCCESS',
      'BAD_PASSWORD',
    ]);
    expect(activity.failuresLastDay).toBe(1);
    expect(activity.attempts[0]?.createdAt.toISOString()).toBe(clock.toISOString());

    const serialized = JSON.stringify(activity);
    expect(serialized).not.toContain(EMAIL);
    expect(serialized).not.toContain(login.session.token);
  });

  it('refuses to report activity without a valid session', async () => {
    expect(await auth.signInActivity(options(), { token: 'forged-token' })).toBeNull();
  });
});

describe('audit trail', () => {
  it('records the actor, action and result of administrative steps without secrets', async () => {
    const session = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (session.status !== 'authenticated') throw new Error('login failed');

    await auth.revokeOtherSessions(options(), { token: session.session.token });

    expect(await countAuditEntries(pool)).toBeGreaterThanOrEqual(3);
    const entries = await listAuditEntries(pool, { limit: 50 });
    const login = entries.find((entry) => entry.action === 'LOGIN_SUCCESS');
    expect(login?.actorEmail).toBe(EMAIL);
    expect(login?.actorUserId).not.toBeNull();

    const dump = await pool.query('select row_to_json(a)::text as row from audit_log a');
    for (const row of dump.rows) {
      expect(row.row).not.toContain(PASSWORD);
      expect(row.row).not.toContain(NEW_PASSWORD);
    }
  });

  it('redacts sensitive keys even when a caller passes them by mistake', async () => {
    await recordAudit(pool, {
      action: 'LOGIN_FAILED',
      metadata: {
        password: 'leaked-value',
        nested: { sessionToken: 'leaked-token' },
        reason: 'test',
      },
    });

    const dump = await pool.query(
      'select metadata::text as metadata from audit_log order by id desc limit 1',
    );
    expect(dump.rows[0]?.metadata).not.toContain('leaked-value');
    expect(dump.rows[0]?.metadata).not.toContain('leaked-token');
    expect(dump.rows[0]?.metadata).toContain('[redacted]');
  });
});
