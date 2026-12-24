import 'dotenv/config';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Prisma, PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';
import {
  BCRYPT_ROUNDS,
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_NAV_ITEMS,
  DEFAULT_SEO_CONFIG,
  DEFAULT_SITE_SETTING,
  EXPECTED_SUPER_ADMINS,
  MIGRATIONS_TABLE,
  PASSWORD_MAX,
  PASSWORD_MIN,
  ResetAborted,
  buildTruncateSql,
  classifyTarget,
  confirmationMatches,
  describeConnectionError,
  describeDbError,
  isImplicitJoinTable,
  loadKnownTables,
  maskDatabaseUrl,
  parseResetArgs,
  resolveAdminEmail,
  resolveAdminPassword,
  type AdminPasswordResolution,
  type DatabaseTarget,
  type ResetOptions,
} from '../scripts/lib/db-reset-guards';

const prisma = new PrismaClient();

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations');
const SCHEMA_FILE = join(process.cwd(), 'prisma', 'schema.prisma');

const HELP = `
Seed the system configuration and the single Super Admin.

Usage:
  pnpm db:seed                        create only what is missing (safe to repeat)
  pnpm db:seed -- --reset --dry-run   preview a reset, change nothing
  pnpm db:seed -- --reset             empty application data, then seed from scratch
  pnpm db:seed -- --help

Reset options:
  --reset               Delete rows from every application table, then re-seed.
                        Keeps the schema, indexes, constraints, extensions and
                        ${MIGRATIONS_TABLE}.
  --dry-run             Print the per-table deletion summary and exit.
  --confirm=<host>      Required when the target is production-like (non-local
                        host, CI, NODE_ENV=production, Railway or Supabase).
                        Must equal the host of DATABASE_URL exactly.

Environment:
  DATABASE_URL          Required. PostgreSQL connection string.
  ADMIN_EMAIL           Optional. Defaults to ${DEFAULT_ADMIN_EMAIL}.
  ADMIN_PASSWORD        Optional but recommended (${PASSWORD_MIN}-${PASSWORD_MAX} chars).
                        When unset, a cryptographically secure password is generated
                        and printed once, because there is no other way to hand it over.
`.trim();

interface TableCount {
  table: string;
  rows: number;
}

function printPasswordNotice(resolution: AdminPasswordResolution, email: string): void {
  if (!resolution.generated) {
    console.log(
      `[ok] Super Admin: ${email} (password read from ADMIN_PASSWORD, stored as a bcrypt hash).`,
    );
    return;
  }
  console.log(`[ok] Super Admin: ${email} (bcrypt hash stored).`);
  console.log('[warn] ADMIN_PASSWORD was not set, so a password was generated for this run.');
  console.log(
    `[warn] Generated password (shown once, never printed again): ${resolution.password}`,
  );
  console.log('[warn] Store it now. Change it later with `pnpm db:password` (NEW_ADMIN_PASSWORD).');
}

async function assertConnection(target: DatabaseTarget): Promise<void> {
  try {
    const [row] = await prisma.$queryRaw<
      { database: string; user: string; version: string }[]
    >`SELECT current_database() AS database, current_user AS "user", version() AS version`;
    console.log(`[info] Connected to ${row.database} as ${row.user} on ${target.host}`);
    console.log(`[info] ${row.version.split(' on ')[0]}`);
  } catch (error) {
    throw new ResetAborted(
      `Cannot connect to the database (${maskDatabaseUrl(process.env.DATABASE_URL)}): ${describeConnectionError(error)}`,
    );
  }
}

async function listApplicationTables(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> ${MIGRATIONS_TABLE}
    ORDER BY tablename
  `;
  return rows.map((row) => row.tablename);
}

/**
 * Guard against running a destructive reset on a database whose structure is not
 * the one this repository describes: missing migration history, pending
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

  // Only delete from tables this repository owns. Anything else means the target
  // is not (or no longer) the Abdulmalik-Musba.com database.
  if (!existsSync(SCHEMA_FILE)) {
    throw new ResetAborted(`Schema file not found: ${SCHEMA_FILE}`);
  }
  const known = loadKnownTables(readFileSync(SCHEMA_FILE, 'utf8'));
  const unknown = tables.filter((table) => !known.has(table) && !isImplicitJoinTable(table));
  if (unknown.length > 0) {
    throw new ResetAborted(
      `Unexpected table(s) in the public schema: ${unknown.join(', ')}. Refusing to reset a database this project does not own.`,
    );
  }

  return tables;
}

async function countRows(tables: string[]): Promise<TableCount[]> {
  const counts: TableCount[] = [];
  for (const table of tables) {
    const [row] = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT count(*) AS count FROM "public"."${table.replace(/"/g, '""')}"`,
    );
    counts.push({ table, rows: Number(row.count) });
  }
  return counts;
}

function printDeletionSummary(target: DatabaseTarget, counts: TableCount[]): number {
  const total = counts.reduce((sum, entry) => sum + entry.rows, 0);
  const empty = counts.filter((entry) => entry.rows === 0).length;

  console.log('');
  console.log('[warn] DESTRUCTIVE OPERATION: every row below will be deleted.');
  console.log(`[warn] Target: ${target.database} on ${target.host}`);
  console.log('');
  for (const entry of counts) {
    if (entry.rows > 0) {
      console.log(`       ${entry.table.padEnd(22)} ${String(entry.rows).padStart(7)} rows`);
    }
  }
  console.log('');
  console.log(
    `       ${'TOTAL'.padEnd(22)} ${String(total).padStart(7)} rows across ${counts.length} tables`,
  );
  if (empty > 0) {
    console.log(`       (${empty} table(s) already empty and omitted above)`);
  }
  console.log('');
  console.log(
    '[info] Will be recreated: 1 SiteSetting, 1 SeoConfig, ' +
      `${DEFAULT_NAV_ITEMS.length} NavItem, 1 SUPER_ADMIN.`,
  );
  console.log(`[info] Preserved: schema, indexes, constraints, extensions, ${MIGRATIONS_TABLE}.`);
  console.log('');
  return total;
}

/**
 * Cheap checks that must happen before opening a connection: a wrong --confirm
 * host, or a production target with no way to ask for confirmation, aborts here.
 */
function preflightConfirmation(target: DatabaseTarget, options: ResetOptions): void {
  if (!options.reset || options.dryRun || !target.requiresConfirmation) {
    return;
  }

  if (options.confirm !== undefined) {
    if (!confirmationMatches(target.host, options.confirm)) {
      throw new ResetAborted(
        `Confirmation mismatch: you passed "${options.confirm}" but the target host is "${target.host}". Nothing was changed.`,
      );
    }
    return;
  }

  if (!process.stdin.isTTY) {
    throw new ResetAborted(
      [
        `This target is production-like (${target.productionSignals.join(', ')}).`,
        `Re-run with: pnpm db:seed -- --reset --confirm=${target.host}`,
        '(stdin is not interactive, so no prompt was possible.)',
      ].join('\n'),
    );
  }
}

/**
 * Runs after the deletion summary. Preflight already rejected a wrong --confirm
 * and a non-interactive production run, so this only covers the prompt path.
 */
async function promptForConfirmation(target: DatabaseTarget): Promise<void> {
  if (!target.requiresConfirmation) {
    return;
  }
  if (!process.stdin.isTTY) {
    throw new ResetAborted(`Re-run with: pnpm db:seed -- --reset --confirm=${target.host}`);
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      `Type the database host "${target.host}" to confirm the reset, or anything else to abort: `,
    );
    if (!confirmationMatches(target.host, answer)) {
      throw new ResetAborted('Confirmation did not match. Nothing was changed.');
    }
  } finally {
    rl.close();
  }
}

async function createDefaultConfiguration(tx: Prisma.TransactionClient): Promise<void> {
  await tx.siteSetting.create({ data: { ...DEFAULT_SITE_SETTING } });
  await tx.seoConfig.create({
    data: { ...DEFAULT_SEO_CONFIG, keywords: [...DEFAULT_SEO_CONFIG.keywords] },
  });
  await tx.navItem.createMany({ data: DEFAULT_NAV_ITEMS.map((item) => ({ ...item })) });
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

async function runReset(target: DatabaseTarget, options: ResetOptions): Promise<boolean> {
  const tables = await assertSchemaIsExpected(target);
  const counts = await countRows(tables);
  printDeletionSummary(target, counts);

  if (options.dryRun) {
    console.log('[info] Dry run: nothing was deleted and nothing was written.');
    return false;
  }

  const resolution = resolveAdminPassword(process.env, {
    required: true,
  }) as AdminPasswordResolution;
  const email = resolveAdminEmail();
  await promptForConfirmation(target);

  // One transaction: either every table is emptied and the defaults are back, or
  // nothing changed at all. lock_timeout makes a busy database fail fast instead
  // of hanging behind another session's locks.
  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '15s'`);
        await tx.$executeRawUnsafe(buildTruncateSql(tables));
        await createDefaultConfiguration(tx);
        await createSuperAdmin(tx, email, resolution.password);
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
  printPasswordNotice(resolution, email);
  return true;
}

async function runSeed(): Promise<void> {
  const email = resolveAdminEmail();
  const existingSuperAdmin = await prisma.adminUser.findFirst({
    where: { role: 'SUPER_ADMIN' },
    orderBy: { createdAt: 'asc' },
  });
  const needsPassword = !existingSuperAdmin || !existingSuperAdmin.passwordHash;
  // Resolve (and validate) the credential before writing anything.
  const resolution = resolveAdminPassword(process.env, { required: needsPassword });

  const existingSetting = await prisma.siteSetting.findUnique({ where: { id: 'default' } });
  if (!existingSetting) {
    await prisma.siteSetting.create({ data: DEFAULT_SITE_SETTING });
    console.log('Seeded default SiteSetting');
  }

  const seo = await prisma.seoConfig.findUnique({ where: { id: 'default' } });
  if (!seo) {
    await prisma.seoConfig.create({
      data: { ...DEFAULT_SEO_CONFIG, keywords: [...DEFAULT_SEO_CONFIG.keywords] },
    });
    console.log('Seeded default SeoConfig');
  }

  // Missing hrefs are added; existing rows keep whatever the Super Admin set.
  const existingHrefs = new Set(
    (await prisma.navItem.findMany({ select: { href: true } })).map((item) => item.href),
  );
  const missingNavItems = DEFAULT_NAV_ITEMS.filter((item) => !existingHrefs.has(item.href));
  if (missingNavItems.length > 0) {
    await prisma.navItem.createMany({ data: missingNavItems.map((item) => ({ ...item })) });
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
        passwordHash: await hash(resolution!.password, BCRYPT_ROUNDS),
      },
    });
    printPasswordNotice(resolution!, email);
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
  }

  if (!existingSuperAdmin.passwordHash) {
    await prisma.adminUser.update({
      where: { id: existingSuperAdmin.id },
      data: { isActive: true, passwordHash: await hash(resolution!.password, BCRYPT_ROUNDS) },
    });
    printPasswordNotice(resolution!, email);
    return;
  }

  if (!existingSuperAdmin.isActive) {
    await prisma.adminUser.update({
      where: { id: existingSuperAdmin.id },
      data: { isActive: true },
    });
    console.log('Reactivated the Super Admin account.');
  }

  console.log('Super Admin already present — left unchanged.');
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
  const options = parseResetArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }

  const target = classifyTarget(process.env.DATABASE_URL);
  preflightConfirmation(target, options);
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
