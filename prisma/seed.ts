import 'dotenv/config';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Prisma, PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

const MIGRATIONS_TABLE = '_prisma_migrations';
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations');
const BCRYPT_ROUNDS = 12;
// Mirrors loginSchema / changePasswordSchema in packages/validation.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;
const LOCAL_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  '0.0.0.0',
  'host.docker.internal',
]);
const EXPECTED_SUPER_ADMINS = 1;
const DEFAULT_NAV_ITEMS = [
  { label: 'Home', href: '/', order: 0 },
  { label: 'About', href: '/about', order: 1 },
  { label: 'Education', href: '/education', order: 2 },
  { label: 'Experience', href: '/experience', order: 3 },
  { label: 'Research', href: '/research', order: 4 },
  { label: 'Projects', href: '/projects', order: 5 },
  { label: 'Publications', href: '/publications', order: 6 },
  { label: 'Skills', href: '/skills', order: 7 },
  { label: 'Achievements', href: '/achievements', order: 8 },
  { label: 'Articles', href: '/articles', order: 9 },
  { label: 'Contact', href: '/contact', order: 10 },
];

const HELP = `
Seed the system configuration and the single Super Admin.

Usage:
  pnpm db:seed                     create only what is missing (safe to repeat)
  pnpm db:seed -- --reset          wipe application data, then seed from scratch
  pnpm db:seed -- --reset --dry-run  show what a reset would delete, change nothing
  pnpm db:seed -- --help

Reset options:
  --reset               Empty every application table (keeps the schema, indexes,
                        constraints and _prisma_migrations), then re-seed.
  --confirm=<host>      Required when the database is not localhost. Must equal the
                        host of DATABASE_URL, e.g. db.<ref>.supabase.co.
  --dry-run             Print the deletion summary and exit without writing.

Environment:
  DATABASE_URL          Required. PostgreSQL connection string.
  ADMIN_PASSWORD        Required to create the Super Admin (${PASSWORD_MIN}-${PASSWORD_MAX} chars).
  ADMIN_EMAIL           Optional. Defaults to admin@abdulmalik-musba.com.
`.trim();

interface Options {
  reset: boolean;
  dryRun: boolean;
  help: boolean;
  confirm?: string;
}

interface DatabaseTarget {
  host: string;
  database: string;
  isLocal: boolean;
  requiresConfirmation: boolean;
}

class ResetAborted extends Error {}

function parseArgs(argv: string[]): Options {
  const options: Options = { reset: false, dryRun: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      // pnpm forwards the separator itself on some versions; ignore it.
      continue;
    } else if (arg === '--reset') {
      options.reset = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--confirm') {
      options.confirm = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--confirm=')) {
      options.confirm = arg.slice('--confirm='.length);
    } else {
      throw new ResetAborted(`Unknown argument: ${arg}. Run with --help for usage.`);
    }
  }

  if (options.dryRun && !options.reset) {
    throw new ResetAborted('--dry-run only applies to --reset.');
  }
  if (options.confirm && !options.reset) {
    throw new ResetAborted('--confirm only applies to --reset.');
  }
  return options;
}

function describeTarget(): DatabaseTarget {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new ResetAborted(
      'DATABASE_URL is not set. Point it at a database before seeding (see .env.example).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ResetAborted('DATABASE_URL is not a valid URL.');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new ResetAborted(`DATABASE_URL must be postgresql://, got ${parsed.protocol}`);
  }

  const host = parsed.hostname.toLowerCase();
  const database = parsed.pathname.replace(/^\/+/, '') || '(default)';
  const isLocal = LOCAL_HOSTS.has(host) || host.endsWith('.localhost');
  // Anything that is not clearly a local database is treated as production-like.
  const productionMarkers = [
    process.env.NODE_ENV === 'production',
    process.env.RAILWAY_ENVIRONMENT !== undefined,
    /(^|\.)supabase\.(co|com|net)$/.test(host),
    /pooler\.supabase\.com$/.test(host),
  ];

  return {
    host,
    database,
    isLocal,
    requiresConfirmation: !isLocal || productionMarkers.some(Boolean),
  };
}

function maskUrl(): string {
  const url = process.env.DATABASE_URL ?? '';
  return url.replace(/^(postgres(?:ql)?:\/\/[^:/@]+):[^@]*@/, '$1:***@');
}

async function assertConnection(target: DatabaseTarget): Promise<void> {
  try {
    const [row] = await prisma.$queryRaw<
      { database: string; user: string; version: string }[]
    >`SELECT current_database() AS database, current_user AS "user", version() AS version`;
    console.log(`[info] Connected to ${row.database} as ${row.user} on ${target.host}`);
    console.log(`[info] ${row.version.split(' on ')[0]}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ResetAborted(`Cannot connect to the database (${maskUrl()}): ${message}`);
  }
}

/**
 * Guard against running a destructive reset on a database whose schema is not
 * the one this repository expects: missing migration history, pending
 * migrations, unknown tables, or missing application tables.
 */
async function assertSchemaIsExpected(target: DatabaseTarget): Promise<string[]> {
  const historyExists = await prisma.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ${MIGRATIONS_TABLE}
    ) AS exists
  `;
  if (!historyExists[0]?.exists) {
    throw new ResetAborted(
      `Database ${target.database} has no ${MIGRATIONS_TABLE} history. Run \`pnpm db:deploy\` first.`,
    );
  }

  const applied = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
  `;
  const appliedNames = new Set(applied.map((row) => row.migration_name));

  if (!existsSync(MIGRATIONS_DIR)) {
    throw new ResetAborted(`Migration directory not found: ${MIGRATIONS_DIR}`);
  }
  const onDisk = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const pending = onDisk.filter((name) => !appliedNames.has(name));
  if (pending.length > 0) {
    throw new ResetAborted(
      `Database is behind the committed migrations (${pending.join(', ')}). Run \`pnpm db:deploy\` first; refusing to reset a partially migrated database.`,
    );
  }

  const tables = await listApplicationTables();
  if (tables.length === 0) {
    throw new ResetAborted('No tables found in the public schema. Run `pnpm db:deploy` first.');
  }

  for (const required of ['AdminUser', 'SiteSetting', 'SeoConfig', 'NavItem']) {
    if (!tables.includes(required)) {
      throw new ResetAborted(
        `Required table "${required}" is missing. Run \`pnpm db:deploy\` first.`,
      );
    }
  }

  // Only truncate tables this repository owns. Anything else means the target is
  // not (or no longer) the Abdulmalik-Musba.com database.
  const known = loadKnownTables();
  const implicitJoinTable = /^_[A-Za-z]+To[A-Za-z]+$/;
  const unknown = tables.filter((table) => !known.has(table) && !implicitJoinTable.test(table));
  if (unknown.length > 0) {
    throw new ResetAborted(
      `Unexpected table(s) in the public schema: ${unknown.join(', ')}. Refusing to reset a database this project does not own.`,
    );
  }

  return tables;
}

/**
 * Tables declared by prisma/schema.prisma (Prisma uses the model name as the
 * table name) plus the implicit many-to-many join tables Prisma generates.
 */
function loadKnownTables(): Set<string> {
  const schemaPath = join(process.cwd(), 'prisma', 'schema.prisma');
  if (!existsSync(schemaPath)) {
    throw new ResetAborted(`Schema file not found: ${schemaPath}`);
  }
  const schema = readFileSync(schemaPath, 'utf8');
  const known = new Set<string>();
  for (const match of schema.matchAll(/^\s*model\s+(\w+)\s*\{/gm)) {
    known.add(match[1]);
  }
  return known;
}

async function listApplicationTables(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> ${MIGRATIONS_TABLE}
    ORDER BY tablename
  `;
  return rows.map((row) => row.tablename);
}

function quoteIdentifier(name: string): string {
  return `"public"."${name.replace(/"/g, '""')}"`;
}

async function countRows(tables: string[]): Promise<{ table: string; rows: number }[]> {
  const counts: { table: string; rows: number }[] = [];
  for (const table of tables) {
    const [row] = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT count(*) AS count FROM ${quoteIdentifier(table)}`,
    );
    counts.push({ table, rows: Number(row.count) });
  }
  return counts;
}

function printDeletionSummary(
  target: DatabaseTarget,
  counts: { table: string; rows: number }[],
): number {
  const total = counts.reduce((sum, entry) => sum + entry.rows, 0);
  console.log('');
  console.log('[warn] DESTRUCTIVE OPERATION: every row below will be deleted.');
  console.log(`[warn] Target: ${target.database} on ${target.host}`);
  console.log('');
  for (const entry of counts) {
    if (entry.rows > 0) {
      console.log(`       ${entry.table.padEnd(22)} ${String(entry.rows).padStart(7)} rows`);
    }
  }
  const empty = counts.filter((entry) => entry.rows === 0).length;
  console.log('');
  console.log(
    `       ${'TOTAL'.padEnd(22)} ${String(total).padStart(7)} rows across ${counts.length} tables`,
  );
  if (empty > 0) {
    console.log(`       (${empty} table(s) already empty and omitted above)`);
  }
  console.log('');
  return total;
}

async function requireConfirmation(target: DatabaseTarget, options: Options): Promise<void> {
  if (!target.requiresConfirmation) {
    return;
  }

  if (options.confirm !== undefined) {
    if (options.confirm.trim().toLowerCase() !== target.host) {
      throw new ResetAborted(
        `Confirmation mismatch: you passed "${options.confirm}" but the target host is "${target.host}". Nothing was changed.`,
      );
    }
    return;
  }

  const instruction = [
    `This database is not local (${target.host}), so a reset requires explicit confirmation.`,
    `Re-run with: pnpm db:seed -- --reset --confirm=${target.host}`,
  ].join('\n');

  if (!process.stdin.isTTY) {
    throw new ResetAborted(
      `${instruction}\n(stdin is not interactive, so no prompt was possible.)`,
    );
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      `Type the database host "${target.host}" to confirm the reset, or anything else to abort: `,
    );
    if (answer.trim().toLowerCase() !== target.host) {
      throw new ResetAborted('Confirmation did not match. Nothing was changed.');
    }
  } finally {
    rl.close();
  }
}

/**
 * Surface the database's own message (e.g. "violates check constraint X") and
 * drop Prisma's row dumps, which can contain password hashes.
 */
function describeDbError(error: unknown): string {
  const raw = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);

  const dbMessage = /message: "((?:[^"\\]|\\.)*)"/.exec(raw);
  if (dbMessage) {
    return dbMessage[1].replace(/\\"/g, '"').slice(0, 300);
  }

  const firstLine = raw
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return (firstLine ?? 'unknown database error').slice(0, 300);
}

function resolveAdminEmail(): string {
  return (process.env.ADMIN_EMAIL ?? 'admin@abdulmalik-musba.com').toLowerCase().trim();
}

function resolveAdminPassword(required: boolean): string | undefined {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    if (!required) {
      return undefined;
    }
    throw new ResetAborted(
      [
        'ADMIN_PASSWORD is required to (re)create the Super Admin.',
        'Windows (Anaconda Prompt):  set "ADMIN_PASSWORD=your-strong-password"',
        'POSIX:                      export ADMIN_PASSWORD=your-strong-password',
        `Passwords must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters. Nothing was changed.`,
      ].join('\n'),
    );
  }
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new ResetAborted(
      `ADMIN_PASSWORD must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters (login schema). Nothing was changed.`,
    );
  }
  return password;
}

async function createDefaultConfiguration(tx: Prisma.TransactionClient): Promise<void> {
  await tx.siteSetting.create({
    data: {
      id: 'default',
      siteName: 'Abdulmalik Musba',
      tagline: 'Personal Portfolio & Digital Legacy Platform',
      footerText: '© {year} Abdulmalik Musba. Built for a lifetime of work.',
      theme: 'dark',
    },
  });
  await tx.seoConfig.create({
    data: {
      id: 'default',
      siteTitle: 'Abdulmalik Musba — Personal Portfolio',
      description:
        'Personal portfolio, research, projects, publications, and writing by Abdulmalik Musba.',
      keywords: ['portfolio', 'research', 'engineering', 'writing'],
    },
  });
  await tx.navItem.createMany({ data: DEFAULT_NAV_ITEMS });
}

async function createSuperAdmin(
  tx: Prisma.TransactionClient,
  email: string,
  password: string,
): Promise<void> {
  await tx.adminUser.create({
    data: {
      email,
      name: 'Admin',
      role: 'SUPER_ADMIN',
      isActive: true,
      passwordHash: await hash(password, BCRYPT_ROUNDS),
    },
  });
}

async function runReset(target: DatabaseTarget, options: Options): Promise<boolean> {
  const tables = await assertSchemaIsExpected(target);
  const counts = await countRows(tables);
  printDeletionSummary(target, counts);

  if (options.dryRun) {
    console.log('[info] Dry run: nothing was deleted and nothing was written.');
    return false;
  }

  const password = resolveAdminPassword(true) as string;
  const email = resolveAdminEmail();
  await requireConfirmation(target, options);

  // One transaction: either every table is emptied and the defaults are back, or
  // nothing changed at all. lock_timeout makes a busy database fail fast instead
  // of hanging behind another session's locks.
  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '15s'`);
        const list = tables.map(quoteIdentifier).join(', ');
        await tx.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
        await createDefaultConfiguration(tx);
        await createSuperAdmin(tx, email, password);
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
  } catch (error) {
    if (process.env.DEBUG_SEED === '1') {
      console.error(error);
    }
    throw new ResetAborted(
      `Reset failed and was rolled back — the database is unchanged.\nReason: ${describeDbError(error)}`,
    );
  }

  console.log(`[ok] Reset complete: ${tables.length} tables emptied and re-seeded.`);
  console.log(
    `[ok] Super Admin: ${email} (password from ADMIN_PASSWORD, stored as a bcrypt hash).`,
  );
  return true;
}

async function runSeed(): Promise<void> {
  const email = resolveAdminEmail();
  const existingSuperAdmin = await prisma.adminUser.findFirst({
    where: { role: 'SUPER_ADMIN' },
    orderBy: { createdAt: 'asc' },
  });
  // Fail before writing anything if the credential that will be needed is absent.
  const password =
    !existingSuperAdmin || !existingSuperAdmin.passwordHash
      ? (resolveAdminPassword(true) as string)
      : undefined;

  // Bootstrap default site settings.
  const existing = await prisma.siteSetting.findUnique({ where: { id: 'default' } });
  if (!existing) {
    await prisma.siteSetting.create({
      data: {
        id: 'default',
        siteName: 'Abdulmalik Musba',
        tagline: 'Personal Portfolio & Digital Legacy Platform',
        footerText: '© {year} Abdulmalik Musba. Built for a lifetime of work.',
        theme: 'dark',
      },
    });
    console.log('Seeded default SiteSetting');
  }

  // Bootstrap default SEO configuration.
  const seo = await prisma.seoConfig.findUnique({ where: { id: 'default' } });
  if (!seo) {
    await prisma.seoConfig.create({
      data: {
        id: 'default',
        siteTitle: 'Abdulmalik Musba — Personal Portfolio',
        description:
          'Personal portfolio, research, projects, publications, and writing by Abdulmalik Musba.',
        keywords: ['portfolio', 'research', 'engineering', 'writing'],
      },
    });
    console.log('Seeded default SeoConfig');
  }

  // Missing hrefs are added; existing rows keep whatever the Super Admin set.
  const existingHrefs = new Set(
    (await prisma.navItem.findMany({ select: { href: true } })).map((item) => item.href),
  );
  const missingNavItems = DEFAULT_NAV_ITEMS.filter((item) => !existingHrefs.has(item.href));
  if (missingNavItems.length > 0) {
    await prisma.navItem.createMany({ data: missingNavItems });
    console.log(`Seeded ${missingNavItems.length} default navigation item(s)`);
  }

  // Social links are deliberately NOT seeded: §80/§81 forbid inventing profiles.

  // §6 — exactly one Super Admin, ever. Lookup is by role, not email, so a
  // changed ADMIN_EMAIL reconciles the existing account instead of adding one.
  if (!existingSuperAdmin) {
    await prisma.adminUser.create({
      data: {
        email,
        name: 'Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
        passwordHash: await hash(password as string, BCRYPT_ROUNDS),
      },
    });
    console.log(`Seeded Super Admin ${email} (password from ADMIN_PASSWORD).`);
    return;
  }

  if (existingSuperAdmin.email !== email) {
    const emailTaken = await prisma.adminUser.findUnique({ where: { email } });
    if (emailTaken) {
      console.warn(
        `[warn] Skipped the email update: ${email} belongs to another admin account (${emailTaken.role}).`,
      );
    } else {
      await prisma.adminUser.update({ where: { id: existingSuperAdmin.id }, data: { email } });
      console.log(`Updated the Super Admin email to ${email} (a single Super Admin is enforced).`);
    }
  } else if (!existingSuperAdmin.passwordHash) {
    await prisma.adminUser.update({
      where: { id: existingSuperAdmin.id },
      data: { isActive: true, passwordHash: await hash(password as string, BCRYPT_ROUNDS) },
    });
    console.log(`Set a password hash for the existing Super Admin (${email}).`);
  } else {
    console.log('Super Admin already present — left unchanged.');
  }
}

async function verifyState(strict: boolean): Promise<void> {
  const superAdminCount = await prisma.adminUser.count({ where: { role: 'SUPER_ADMIN' } });
  if (superAdminCount !== EXPECTED_SUPER_ADMINS) {
    throw new ResetAborted(
      `Invariant violated: ${superAdminCount} SUPER_ADMIN accounts exist, expected ${EXPECTED_SUPER_ADMINS} (§6).`,
    );
  }

  const superAdmin = await prisma.adminUser.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!superAdmin?.passwordHash) {
    throw new ResetAborted('The Super Admin has no password hash; run `pnpm db:password`.');
  }
  if (!superAdmin.isActive) {
    console.warn('[warn] The Super Admin account is not active.');
  }

  const [settings, seo, nav] = await Promise.all([
    prisma.siteSetting.count(),
    prisma.seoConfig.count(),
    prisma.navItem.count(),
  ]);

  const summary = `superAdmins=${superAdminCount} settings=${settings} seo=${seo} nav=${nav}`;

  if (strict) {
    if (settings !== 1 || seo !== 1 || nav !== DEFAULT_NAV_ITEMS.length) {
      throw new ResetAborted(
        `Unexpected seed result (${summary}); expected settings=1 seo=1 nav=${DEFAULT_NAV_ITEMS.length}.`,
      );
    }
    const history = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) AS count FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    `;
    console.log(`[ok] Verified: ${summary} migrations=${Number(history[0].count)}`);
  } else {
    if (settings !== 1 || seo !== 1) {
      console.warn(`[warn] Unexpected configuration row counts (${summary}).`);
    }
    console.log(`[ok] Verified: ${summary}`);
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }

  const target = describeTarget();
  await assertConnection(target);

  if (!options.reset) {
    await runSeed();
    await verifyState(false);
    console.log('Seed complete.');
    return;
  }

  const changed = await runReset(target, options);
  if (!changed) {
    return;
  }
  await verifyState(true);
  console.log('Seed complete.');
}

main()
  .catch((error) => {
    if (error instanceof ResetAborted) {
      console.error(`\n[error] ${error.message}`);
    } else {
      console.error('\n[error] Unexpected failure:');
      console.error(error);
    }
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
