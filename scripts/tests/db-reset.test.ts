import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BCRYPT_ROUNDS,
  DEFAULT_NAV_ITEMS,
  DEFAULT_SEO_CONFIG,
  DEFAULT_SITE_SETTING,
  EXPECTED_SUPER_ADMINS,
  PASSWORD_MAX,
  PASSWORD_MIN,
  ResetAborted,
  buildTruncateSql,
  classifyTarget,
  confirmationMatches,
  describeConnectionError,
  describeDbError,
  generateAdminPassword,
  isImplicitJoinTable,
  loadKnownTables,
  maskDatabaseUrl,
  parseResetArgs,
  resolveAdminEmail,
  resolveAdminPassword,
} from '../lib/db-reset-guards';

/**
 * Unit tests always run. The integration block needs an isolated database and is
 * skipped unless TEST_DATABASE_URL is set, e.g.
 *
 *   TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/portfolio_reset_test pnpm test:db-reset
 *
 * It never reads DATABASE_URL, so a development or production connection string
 * in the shell cannot be picked up by accident.
 */

const repoRoot = process.cwd();
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const PRISMA_CLI = join(repoRoot, 'node_modules', 'prisma', 'build', 'index.js');
const SEED_ENTRY = join(repoRoot, 'prisma', 'seed.ts');

interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function childEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test' };
  // Never inherit production switches from the caller's shell.
  delete env.CI;
  delete env.RAILWAY_ENVIRONMENT;
  delete env.ADMIN_PASSWORD;
  delete env.ADMIN_EMAIL;
  env.DATABASE_URL = TEST_DATABASE_URL;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function runSeed(args: string[], overrides: Record<string, string | undefined> = {}): RunResult {
  const result = spawnSync(process.execPath, ['--import', 'tsx', SEED_ENTRY, ...args], {
    cwd: repoRoot,
    env: childEnv(overrides),
    encoding: 'utf8',
    timeout: 180_000,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

// ---------------------------------------------------------------------------
// Pure logic
// ---------------------------------------------------------------------------

describe('parseResetArgs', () => {
  it('defaults to a plain seed', () => {
    expect(parseResetArgs([])).toEqual({ reset: false, dryRun: false, help: false });
  });

  it('accepts --reset and --dry-run together', () => {
    expect(parseResetArgs(['--reset', '--dry-run'])).toMatchObject({ reset: true, dryRun: true });
  });

  it('ignores the argument separator pnpm forwards', () => {
    expect(parseResetArgs(['--', '--reset'])).toMatchObject({ reset: true });
    expect(parseResetArgs(['--'])).toMatchObject({ reset: false });
  });

  it('reads --confirm in both forms', () => {
    expect(parseResetArgs(['--reset', '--confirm=db.x.supabase.co']).confirm).toBe(
      'db.x.supabase.co',
    );
    expect(parseResetArgs(['--reset', '--confirm', 'db.x.supabase.co']).confirm).toBe(
      'db.x.supabase.co',
    );
  });

  it('rejects unknown flags instead of ignoring them', () => {
    expect(() => parseResetArgs(['--resett'])).toThrow(ResetAborted);
  });

  it('rejects reset-only flags without --reset', () => {
    expect(() => parseResetArgs(['--dry-run'])).toThrow(/only applies to --reset/);
    expect(() => parseResetArgs(['--confirm=db.x'])).toThrow(/only applies to --reset/);
  });
});

describe('classifyTarget', () => {
  const localUrl = 'postgresql://u:p@localhost:5432/portfolio_dev';

  it('treats local hosts as non-production', () => {
    for (const url of [
      localUrl,
      'postgresql://u:p@127.0.0.1:5432/db',
      'postgresql://u:p@[::1]:5432/db',
    ]) {
      const target = classifyTarget(url, {});
      expect(target.isLocal).toBe(true);
      expect(target.requiresConfirmation).toBe(false);
    }
  });

  it('requires confirmation for a remote host', () => {
    const target = classifyTarget('postgresql://u:p@db.abcdefg.supabase.co:5432/postgres', {});
    expect(target.isLocal).toBe(false);
    expect(target.requiresConfirmation).toBe(true);
    expect(target.host).toBe('db.abcdefg.supabase.co');
  });

  it('flags Supabase endpoints even through the session pooler', () => {
    const target = classifyTarget(
      'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
      {},
    );
    expect(target.productionSignals).toContain('host is a Supabase endpoint');
  });

  it('treats NODE_ENV=production, Railway and CI as production signals on localhost', () => {
    expect(classifyTarget(localUrl, { NODE_ENV: 'production' }).requiresConfirmation).toBe(true);
    expect(
      classifyTarget(localUrl, { RAILWAY_ENVIRONMENT: 'production' }).requiresConfirmation,
    ).toBe(true);
    expect(classifyTarget(localUrl, { CI: 'true' }).requiresConfirmation).toBe(true);
    expect(classifyTarget(localUrl, { CI: '0' }).requiresConfirmation).toBe(false);
  });

  it('rejects a missing, malformed or non-postgres URL', () => {
    expect(() => classifyTarget(undefined, {})).toThrow(/DATABASE_URL is not set/);
    expect(() => classifyTarget('not a url', {})).toThrow(/not a valid URL/);
    expect(() => classifyTarget('mysql://u:p@localhost:3306/db', {})).toThrow(/postgresql/);
  });
});

describe('confirmationMatches', () => {
  it('compares the host case-insensitively and trims', () => {
    expect(confirmationMatches('db.x.supabase.co', 'DB.X.supabase.CO')).toBe(true);
    expect(confirmationMatches('db.x.supabase.co', '  db.x.supabase.co ')).toBe(true);
  });

  it('rejects a different host or no value', () => {
    expect(confirmationMatches('db.x.supabase.co', 'db.y.supabase.co')).toBe(false);
    expect(confirmationMatches('db.x.supabase.co', undefined)).toBe(false);
  });
});

describe('deletion plan', () => {
  it('truncates in one statement with identity reset and cascade', () => {
    const sql = buildTruncateSql(['AdminUser', 'NavItem']);
    expect(sql).toBe(
      'TRUNCATE TABLE "public"."AdminUser", "public"."NavItem" RESTART IDENTITY CASCADE',
    );
  });

  it('never lets a caller build an empty statement', () => {
    expect(() => buildTruncateSql([])).toThrow(ResetAborted);
  });

  it('recognises the models declared in schema.prisma', () => {
    const known = loadKnownTables(`
      datasource db { provider = "postgresql" }
      model AdminUser {
        id String @id
      }
      model NavItem {
        id String @id
      }
    `);
    expect([...known]).toEqual(['AdminUser', 'NavItem']);
  });

  it('recognises implicit many-to-many join tables', () => {
    expect(isImplicitJoinTable('_ProjectToTechnology')).toBe(true);
    expect(isImplicitJoinTable('Profile')).toBe(false);
  });
});

describe('secret handling', () => {
  it('strips the password from a connection string', () => {
    const masked = maskDatabaseUrl('postgresql://postgres:s3cret@db.x.supabase.co:5432/postgres');
    expect(masked).toBe('postgresql://postgres:***@db.x.supabase.co:5432/postgres');
    expect(masked).not.toContain('s3cret');
  });

  it('turns a Prisma connection blob into one actionable line', () => {
    const error = new Error(
      '\nInvalid `prisma.$queryRaw()` invocation:\n\n\n' +
        "Can't reach database server at `localhost:5432`\n\n" +
        'Please make sure your database server is running at `localhost:5432`.',
    );
    expect(describeConnectionError(error)).toBe("Can't reach database server at `localhost:5432`");
  });

  it('reports the database message without leaking row data', () => {
    const error = new Error(
      'Invalid invocation\n\nConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "23514", message: "new row for relation \\"AdminUser\\" violates check constraint \\"tmp_block\\"", detail: Some("Failing row contains (id, a@b.c, $2a$12$hashhash)"), hint: None }) })',
    );
    const description = describeDbError(error);
    expect(description).toBe(
      'new row for relation "AdminUser" violates check constraint "tmp_block"',
    );
    expect(description).not.toContain('$2a$');
  });
});

describe('admin password policy', () => {
  it('uses ADMIN_PASSWORD when configured', () => {
    expect(resolveAdminPassword({ ADMIN_PASSWORD: 'ConfiguredPass1' }, { required: true })).toEqual(
      {
        password: 'ConfiguredPass1',
        generated: false,
      },
    );
  });

  it('generates a secure password when ADMIN_PASSWORD is absent', () => {
    const resolution = resolveAdminPassword({ ADMIN_PASSWORD: '' }, { required: true });
    expect(resolution?.generated).toBe(true);
    expect(resolution!.password).toHaveLength(24);
    expect(resolution!.password).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('returns nothing when a password is not needed', () => {
    expect(resolveAdminPassword({}, { required: false })).toBeUndefined();
  });

  it('enforces the login schema bounds', () => {
    expect(() => resolveAdminPassword({ ADMIN_PASSWORD: 'short' }, { required: true })).toThrow(
      new RegExp(`${PASSWORD_MIN}-${PASSWORD_MAX}`),
    );
    expect(() =>
      resolveAdminPassword({ ADMIN_PASSWORD: 'x'.repeat(PASSWORD_MAX + 1) }, { required: true }),
    ).toThrow(ResetAborted);
  });

  it('produces unique, hashable passwords', async () => {
    const passwords = new Set(Array.from({ length: 50 }, () => generateAdminPassword()));
    expect(passwords.size).toBe(50);

    const password = generateAdminPassword();
    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    expect(passwordHash.startsWith('$2')).toBe(true);
    expect(await compare(password, passwordHash)).toBe(true);
    expect(await compare(`${password}x`, passwordHash)).toBe(false);
  });

  it('falls back to the documented Super Admin email', () => {
    expect(resolveAdminEmail({})).toBe('admin@abdulmalik-musba.com');
    expect(resolveAdminEmail({ ADMIN_EMAIL: 'Owner@Example.COM ' })).toBe('owner@example.com');
  });
});

describe('bootstrap defaults', () => {
  it('keeps the 11 navigation items in order with unique hrefs', () => {
    expect(DEFAULT_NAV_ITEMS).toHaveLength(11);
    expect(new Set(DEFAULT_NAV_ITEMS.map((item) => item.href)).size).toBe(11);
    expect(DEFAULT_NAV_ITEMS.map((item) => item.order)).toEqual([...Array(11).keys()]);
    expect(DEFAULT_NAV_ITEMS[0]).toEqual({ label: 'Home', href: '/', order: 0 });
  });

  it('keeps single default configuration rows', () => {
    expect(DEFAULT_SITE_SETTING.id).toBe('default');
    expect(DEFAULT_SEO_CONFIG.id).toBe('default');
    expect(EXPECTED_SUPER_ADMINS).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Integration (requires TEST_DATABASE_URL)
// ---------------------------------------------------------------------------

const integration = TEST_DATABASE_URL ? describe : describe.skip;
const migrationsApplied = existsSync(PRISMA_CLI);

integration('seed reset against an isolated database', () => {
  let db: PrismaClient;

  async function tableNames(): Promise<string[]> {
    const rows = await db.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
      ORDER BY tablename
    `;
    return rows.map((row) => row.tablename);
  }

  async function emptyAllTables(): Promise<void> {
    const list = (await tableNames()).map((table) => `"public"."${table}"`).join(', ');
    await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  }

  async function migrationCount(): Promise<number> {
    const [row] = await db.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) AS count FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    `;
    return Number(row.count);
  }

  async function seedContent(): Promise<void> {
    await db.education.create({
      data: {
        id: 'edu-test',
        institution: 'Test University',
        degree: 'BSc',
        startDate: new Date(),
      },
    });
    await db.contactSubmission.create({
      data: { id: 'sub-test', name: 'Visitor', email: 'v@example.com', message: 'hello' },
    });
    const admin = await db.adminUser.findFirst({ where: { role: 'SUPER_ADMIN' } });
    await db.authSession.create({
      data: {
        id: 'sess-test',
        adminUserId: admin!.id,
        token: 'token-test',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
  }

  beforeAll(() => {
    if (!migrationsApplied) {
      throw new Error(`Prisma CLI not found at ${PRISMA_CLI}; run pnpm install first.`);
    }
    const deploy = spawnSync(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
      cwd: repoRoot,
      env: childEnv(),
      encoding: 'utf8',
      timeout: 240_000,
    });
    if (deploy.status !== 0) {
      throw new Error(`prisma migrate deploy failed:\n${deploy.stdout}\n${deploy.stderr}`);
    }
    db = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  }, 300_000);

  afterAll(async () => {
    await db?.$disconnect();
  });

  it('normal seed creates the bootstrap records and is idempotent', async () => {
    await emptyAllTables();

    const first = runSeed([], { ADMIN_PASSWORD: 'NormalSeedPass1!' });
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Seed complete.');
    expect(await db.adminUser.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
    expect(await db.siteSetting.count()).toBe(1);
    expect(await db.seoConfig.count()).toBe(1);
    expect(await db.navItem.count()).toBe(DEFAULT_NAV_ITEMS.length);

    const second = runSeed([], { ADMIN_PASSWORD: 'NormalSeedPass1!' });
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('Super Admin already present');
    expect(await db.adminUser.count()).toBe(1);
    expect(await db.navItem.count()).toBe(DEFAULT_NAV_ITEMS.length);
  }, 240_000);

  it('generates a password when ADMIN_PASSWORD is not set and stores a bcrypt hash', async () => {
    await emptyAllTables();

    const result = runSeed([], { ADMIN_PASSWORD: '' });
    expect(result.status).toBe(0);
    const match = /Generated password \(shown once, never printed again\): (\S+)/.exec(
      result.stdout,
    );
    expect(match).not.toBeNull();

    const password = match![1];
    const admin = await db.adminUser.findFirst({ where: { role: 'SUPER_ADMIN' } });
    expect(admin?.passwordHash).not.toBeNull();
    expect(await compare(password, admin!.passwordHash!)).toBe(true);
    // The hash is never printed.
    expect(result.stdout).not.toContain(admin!.passwordHash!);
  }, 240_000);

  it('dry run reports the plan and changes nothing', async () => {
    await emptyAllTables();
    expect(runSeed([], { ADMIN_PASSWORD: 'DryRunPass123!' }).status).toBe(0);
    await seedContent();
    const migrationsBefore = await migrationCount();

    const result = runSeed(['--reset', '--dry-run']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('DESTRUCTIVE OPERATION');
    expect(result.stdout).toContain('Education');
    expect(result.stdout).toContain('Dry run: nothing was deleted');

    expect(await db.education.count()).toBe(1);
    expect(await db.contactSubmission.count()).toBe(1);
    expect(await migrationCount()).toBe(migrationsBefore);
  }, 240_000);

  it('reset removes content, preserves migrations and re-creates defaults', async () => {
    await emptyAllTables();
    expect(runSeed([], { ADMIN_PASSWORD: 'BeforeResetPass1!' }).status).toBe(0);
    await seedContent();

    const migrationsBefore = await migrationCount();
    expect(migrationsBefore).toBeGreaterThan(0);

    const result = runSeed(['--reset'], { ADMIN_PASSWORD: 'AfterResetPass123!' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Reset complete');
    expect(result.stdout).toContain('Verified:');

    expect(await db.education.count()).toBe(0);
    expect(await db.contactSubmission.count()).toBe(0);
    expect(await db.authSession.count()).toBe(0);
    expect(await db.adminUser.count()).toBe(1);
    expect(await db.adminUser.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
    expect(await db.siteSetting.count()).toBe(1);
    expect(await db.seoConfig.count()).toBe(1);
    expect(await db.navItem.count()).toBe(DEFAULT_NAV_ITEMS.length);
    expect(await migrationCount()).toBe(migrationsBefore);

    const admin = await db.adminUser.findFirst({ where: { role: 'SUPER_ADMIN' } });
    expect(admin?.isActive).toBe(true);
    expect(admin?.failedLoginAttempts).toBe(0);
    expect(admin?.lockedUntil).toBeNull();
    expect(await compare('AfterResetPass123!', admin!.passwordHash!)).toBe(true);
    expect(await compare('BeforeResetPass1!', admin!.passwordHash!)).toBe(false);
  }, 240_000);

  it('the database still refuses a second SUPER_ADMIN', async () => {
    const existing = await db.adminUser.findFirst({ where: { role: 'SUPER_ADMIN' } });
    expect(existing).not.toBeNull();

    await expect(
      db.adminUser.create({
        data: { email: 'second-super@example.com', role: 'SUPER_ADMIN', isActive: true },
      }),
    ).rejects.toThrow(/single_super_admin|unique/i);
    expect(await db.adminUser.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
  }, 60_000);

  it('rolls back completely when the transaction fails', async () => {
    await emptyAllTables();
    expect(runSeed([], { ADMIN_PASSWORD: 'RollbackPass123!' }).status).toBe(0);
    await seedContent();

    await db.$executeRawUnsafe(
      `ALTER TABLE "AdminUser" ADD CONSTRAINT tmp_block_admin CHECK (email <> 'blocked@example.com')`,
    );
    try {
      const result = runSeed(['--reset'], {
        ADMIN_PASSWORD: 'RollbackPass456!',
        ADMIN_EMAIL: 'blocked@example.com',
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('rolled back');
      expect(result.stderr).not.toMatch(/\$2[aby]\$/);
    } finally {
      await db.$executeRawUnsafe(`ALTER TABLE "AdminUser" DROP CONSTRAINT tmp_block_admin`);
    }

    // Nothing was deleted: the pre-reset rows survive.
    expect(await db.education.count()).toBe(1);
    expect(await db.contactSubmission.count()).toBe(1);
    expect(await db.adminUser.count()).toBe(1);
    expect(await db.navItem.count()).toBe(DEFAULT_NAV_ITEMS.length);
  }, 240_000);

  it('rejects a confirmation host that does not match, before connecting', async () => {
    const started = Date.now();
    const result = runSeed(['--reset', '--confirm=db.wrong.supabase.co'], {
      DATABASE_URL: 'postgresql://u:p@db.never-connected.supabase.co:5432/postgres',
      ADMIN_PASSWORD: 'MismatchPass123!',
    });
    const elapsed = Date.now() - started;

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Confirmation mismatch');
    expect(elapsed).toBeLessThan(30_000);
  }, 120_000);

  it('refuses a non-interactive production reset without --confirm', async () => {
    const result = runSeed(['--reset'], { CI: 'true', ADMIN_PASSWORD: 'CiGuardPass123!' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Re-run with: pnpm db:seed -- --reset --confirm=localhost');
    expect(result.stdout).not.toContain('Reset complete');
    expect(await db.adminUser.count()).toBe(1);
  }, 120_000);

  it('aborts when the schema contains tables this project does not own', async () => {
    await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ForeignThing" (id int)`);
    try {
      const result = runSeed(['--reset'], { ADMIN_PASSWORD: 'ForeignTablePass1!' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Unexpected table(s) in the public schema: ForeignThing');
    } finally {
      await db.$executeRawUnsafe(`DROP TABLE "ForeignThing"`);
    }
  }, 240_000);
});
