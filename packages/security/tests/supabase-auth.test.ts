import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { testPool, truncateAll } from '../../database/tests/helpers';
import type { AuthServiceOptions } from '../src/auth/service';
import * as auth from '../src/auth/service';
import { SecurityError } from '../src/errors';
import {
  buildAdminProvisioningSql,
  createSupabaseAdminUser,
  createSupabaseAuthProvider,
  type SupabaseAuthProvider,
  type SupabaseAuthUser,
} from '../src/supabase/admin';
import { totpCode } from '../src/totp';

const EMAIL = 'owner@example.com';
const PASSWORD = 'a-long-supabase-passphrase-2026';
const NEW_PASSWORD = 'a-new-supabase-passphrase-2027';
const START = new Date('2026-12-27T09:00:00Z');

class FakeSupabaseAuth implements SupabaseAuthProvider {
  readonly users = new Map<string, { id: string; email: string; password: string }>();
  readonly createInputs: Array<{ email: string; password: string }> = [];
  deleted = false;

  constructor(private readonly invalidId = false) {}

  async createUser(input: { email: string; password: string }): Promise<SupabaseAuthUser> {
    this.createInputs.push(input);
    if (this.users.has(input.email)) {
      throw new SecurityError('An account with that email already exists', 'email_exists', 409);
    }
    const user = {
      id: this.invalidId ? 'not-a-uuid' : randomUUID(),
      email: input.email,
      password: input.password,
    };
    this.users.set(input.email, user);
    return { id: user.id, email: user.email };
  }

  async signInWithPassword(input: {
    email: string;
    password: string;
  }): Promise<SupabaseAuthUser | null> {
    const user = this.users.get(input.email);
    if (!user || user.password !== input.password) return null;
    return { id: user.id, email: user.email };
  }

  async updatePassword(userId: string, password: string): Promise<void> {
    const user = [...this.users.values()].find((candidate) => candidate.id === userId);
    if (!user)
      throw new SecurityError(
        'The Supabase Auth user no longer exists',
        'auth_user_not_found',
        502,
      );
    user.password = password;
  }
}

let pool: Pool;
let clock: Date;
let supabase: FakeSupabaseAuth;

const now = (): Date => new Date(clock);

function options(overrides: Partial<AuthServiceOptions> = {}): AuthServiceOptions {
  return {
    db: pool,
    encryptionKey: Buffer.alloc(32, 7),
    now,
    policy: { absoluteMinutes: 60, idleMinutes: 10, challengeMinutes: 5, recoveryMinutes: 30 },
    supabaseAuth: supabase,
    ...overrides,
  };
}

async function provision(password = PASSWORD): Promise<string> {
  const created = await createSupabaseAdminUser(supabase, { email: EMAIL, password });
  await pool.query(created.sql);
  return created.authUserId;
}

beforeAll(() => {
  pool = testPool();
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
  clock = new Date(START);
  supabase = new FakeSupabaseAuth();
});

describe('Supabase Auth administrator creation', () => {
  it('creates the Auth user, validates its UUID and emits provisioning SQL', async () => {
    const created = await createSupabaseAdminUser(supabase, { email: EMAIL, password: PASSWORD });

    expect(created.email).toBe(EMAIL);
    expect(created.authUserId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(supabase.createInputs).toEqual([{ email: EMAIL, password: PASSWORD }]);
    expect(created.sql).toContain(created.authUserId);
    expect(created.sql).toContain(EMAIL);
    expect(created.sql).toContain("'SUPER_ADMIN'");
    expect(created.sql).not.toContain(PASSWORD);
    expect(created.sql).not.toContain('SUPABASE_SECRET_KEY');
  });

  it('rejects a duplicate email without creating a second Auth user', async () => {
    await supabase.createUser({ email: EMAIL, password: PASSWORD });

    await expect(
      createSupabaseAdminUser(supabase, { email: EMAIL, password: NEW_PASSWORD }),
    ).rejects.toMatchObject({ code: 'email_exists', status: 409 });
    expect(supabase.users.size).toBe(1);
  });

  it('rejects an invalid email before calling Supabase', async () => {
    await expect(
      createSupabaseAdminUser(supabase, { email: 'not-an-email', password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'invalid_email' });
    expect(supabase.createInputs).toHaveLength(0);
  });

  it('rejects an invalid UUID returned by Supabase', async () => {
    const invalid = new FakeSupabaseAuth(true);
    await expect(
      createSupabaseAdminUser(invalid, { email: EMAIL, password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'auth_user_id_invalid', status: 502 });
  });

  it('leaves the Auth user intact when role provisioning has not run', async () => {
    const created = await createSupabaseAdminUser(supabase, { email: EMAIL, password: PASSWORD });
    expect(supabase.users.has(EMAIL)).toBe(true);
    expect(supabase.deleted).toBe(false);
    expect(created.sql).toContain('auth_user_id');

    const rows = await pool.query('select count(*)::int as count from admin_user');
    expect(rows.rows[0]?.count).toBe(0);
  });

  it('refuses a missing service key or an invalid Supabase URL', () => {
    expect(() =>
      createSupabaseAuthProvider({ url: 'https://example.supabase.co', secretKey: '' }),
    ).toThrow(/SUPABASE_SECRET_KEY/);
    expect(() =>
      createSupabaseAuthProvider({ url: 'not-a-url', secretKey: 'sb_secret_test' }),
    ).toThrow(/SUPABASE_URL/);
    expect(() =>
      createSupabaseAuthProvider({
        url: 'http://example.supabase.co',
        secretKey: 'sb_secret_test',
      }),
    ).toThrow(/HTTPS/);
  });

  it('surfaces Supabase unavailability without creating a profile row', async () => {
    const unavailable: SupabaseAuthProvider = {
      createUser: async () => {
        throw new SecurityError('Supabase Auth is unavailable', 'auth_provider_unavailable', 503);
      },
      signInWithPassword: async () => null,
      updatePassword: async () => undefined,
    };

    await expect(
      createSupabaseAdminUser(unavailable, { email: EMAIL, password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'auth_provider_unavailable', status: 503 });
    const rows = await pool.query('select count(*)::int as count from admin_user');
    expect(rows.rows[0]?.count).toBe(0);
  });

  it('escapes an email in the generated SQL and never accepts a client role', () => {
    const sql = buildAdminProvisioningSql({
      authUserId: randomUUID(),
      email: "owner+tag'@example.com",
    });

    expect(sql).toContain("owner+tag''@example.com");
    expect(sql).toContain("'SUPER_ADMIN'");
    expect(sql).not.toContain(PASSWORD);
  });
});

describe('Supabase role provisioning', () => {
  it('links the Auth UUID to exactly one SUPER_ADMIN and is idempotent', async () => {
    const authUserId = await provision();

    const first = await pool.query(
      'select email, auth_user_id, role, password_hash from admin_user',
    );
    expect(first.rows).toEqual([
      {
        email: EMAIL,
        auth_user_id: authUserId,
        role: 'SUPER_ADMIN',
        password_hash: null,
      },
    ]);

    await pool.query(buildAdminProvisioningSql({ authUserId, email: EMAIL }));
    const count = await pool.query('select count(*)::int as count from admin_user');
    expect(count.rows[0]?.count).toBe(1);
    const audit = await pool.query(
      "select count(*)::int as count from audit_log where action = 'ADMIN_USER_CREATED'",
    );
    expect(audit.rows[0]?.count).toBe(1);
  });

  it('rolls back when the Auth UUID and email point at different rows', async () => {
    await auth.createSuperAdmin(options({ supabaseAuth: null }), {
      email: 'first@example.com',
      password: PASSWORD,
    });
    await auth.createSuperAdmin(options({ supabaseAuth: null }), {
      email: 'second@example.com',
      password: PASSWORD,
    });
    const first = await pool.query("select id from admin_user where email = 'first@example.com'");
    const authUserId = randomUUID();
    await pool.query(
      'update admin_user set auth_user_id = $1, password_hash = null where id = $2',
      [authUserId, first.rows[0]?.id],
    );

    await expect(
      pool.query(buildAdminProvisioningSql({ authUserId, email: 'second@example.com' })),
    ).rejects.toThrow(/different administrator rows/);

    const rows = await pool.query('select email, auth_user_id from admin_user order by email');
    expect(rows.rows).toEqual([
      { email: 'first@example.com', auth_user_id: authUserId },
      { email: 'second@example.com', auth_user_id: null },
    ]);
  });

  it('links an existing legacy email without creating a duplicate row', async () => {
    await auth.createSuperAdmin(options({ supabaseAuth: null }), {
      email: EMAIL,
      password: PASSWORD,
    });
    const authUserId = await provision(NEW_PASSWORD);

    const rows = await pool.query(
      'select email, auth_user_id, role, password_hash from admin_user',
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({
      email: EMAIL,
      auth_user_id: authUserId,
      role: 'SUPER_ADMIN',
      password_hash: null,
    });

    const oldPassword = await auth.loginWithPassword(options(), {
      email: EMAIL,
      password: PASSWORD,
    });
    expect(oldPassword).toEqual({ status: 'invalid_credentials' });
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: NEW_PASSWORD })).status,
    ).toBe('authenticated');
  });
});

describe('Supabase-backed login and security features', () => {
  it('authenticates through Supabase and issues the existing application session', async () => {
    await provision();

    const result = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(result.status).toBe('authenticated');
    if (result.status !== 'authenticated') return;

    expect(result.session.user.email).toBe(EMAIL);
    expect(result.session.user.role).toBe('SUPER_ADMIN');
    expect(await auth.validateSession(options(), result.session.token)).not.toBeNull();
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: 'wrong-password-1234' }))
        .status,
    ).toBe('invalid_credentials');
  });

  it('preserves TOTP MFA for a Supabase-backed account', async () => {
    await provision();
    const login = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    if (login.status !== 'authenticated') throw new Error('login failed');

    const start = await auth.beginMfaEnrolment(options(), { token: login.session.token });
    if (start.status !== 'ready') throw new Error('enrolment did not start');
    const code = totpCode(start.secret, Math.floor(clock.getTime() / 1000));
    expect(await auth.confirmMfaEnrolment(options(), { token: login.session.token, code })).toEqual(
      { status: 'enrolled' },
    );

    clock = new Date(clock.getTime() + 60_000);
    const second = await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD });
    expect(second.status).toBe('mfa_required');
    if (second.status !== 'mfa_required') return;

    expect(
      await auth.completeMfaChallenge(options(), {
        challengeToken: second.challengeToken,
        code: totpCode(start.secret, Math.floor(clock.getTime() / 1000)),
      }),
    ).toMatchObject({ status: 'authenticated' });
  });

  it('changes the password in Supabase and revokes other sessions', async () => {
    await provision();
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
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: PASSWORD })).status,
    ).toBe('invalid_credentials');
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: NEW_PASSWORD })).status,
    ).toBe('authenticated');
    expect(supabase.users.get(EMAIL)?.password).toBe(NEW_PASSWORD);
  });

  it('resets a Supabase password with the existing single-use recovery token', async () => {
    await provision();
    const issued = await auth.issueRecoveryToken(options(), { email: EMAIL });
    expect(issued).not.toBeNull();

    expect(
      await auth.resetPasswordWithRecovery(options(), {
        token: issued!.token,
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ status: 'reset' });
    expect(
      (await auth.loginWithPassword(options(), { email: EMAIL, password: NEW_PASSWORD })).status,
    ).toBe('authenticated');
  });

  it('fails closed when Supabase Auth is unavailable for a linked account', async () => {
    await provision();
    const unavailable: SupabaseAuthProvider = {
      createUser: async () => {
        throw new Error('not used');
      },
      signInWithPassword: async () => {
        throw new SecurityError('Supabase Auth is unavailable', 'auth_provider_unavailable', 503);
      },
      updatePassword: async () => undefined,
    };

    await expect(
      auth.loginWithPassword(options({ supabaseAuth: unavailable }), {
        email: EMAIL,
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'auth_provider_unavailable', status: 503 });
  });

  it('does not use a local fallback when a linked account has no Supabase adapter', async () => {
    await provision();
    await expect(
      auth.loginWithPassword(options({ supabaseAuth: null }), {
        email: EMAIL,
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'security_not_configured' });
  });
});
