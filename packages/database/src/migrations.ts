import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { SqlExecutor } from './sql';

export interface MigrationFile {
  version: string;
  name: string;
  sql: string;
  checksum: string;
}

export interface AppliedMigration {
  version: string;
  name: string;
  checksum: string;
  appliedAt: Date;
}

export interface MigrateResult {
  applied: string[];
  alreadyApplied: string[];
}

export class MigrationDriftError extends Error {
  override name = 'MigrationDriftError';
}

const MIGRATION_FILE_PATTERN = /^(?<version>\d{4})_(?<name>[a-z0-9_]+)\.sql$/;

/**
 * Finds `database/migrations` from the working directory upwards, because the CLI runs at the
 * repository root while `next start` runs inside `apps/web` in the deployed image.
 */
export function resolveMigrationsDir(startDir: string = process.cwd()): string {
  let dir = path.resolve(startDir);
  for (;;) {
    const candidate = path.join(dir, 'database', 'migrations');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return path.join(path.resolve(startDir), 'database', 'migrations');
    dir = parent;
  }
}

export function defaultMigrationsDir(): string {
  return process.env.MIGRATIONS_DIR ?? resolveMigrationsDir();
}

export async function loadMigrations(
  dir: string = defaultMigrationsDir(),
): Promise<MigrationFile[]> {
  const entries = await readdir(dir);
  const migrations: MigrationFile[] = [];

  for (const entry of entries) {
    const match = MIGRATION_FILE_PATTERN.exec(entry);
    const version = match?.groups?.version;
    const name = match?.groups?.name;
    if (!version || !name) continue;

    const sql = await readFile(path.join(dir, entry), 'utf8');
    migrations.push({
      version,
      name,
      sql,
      checksum: createHash('sha256').update(sql).digest('hex'),
    });
  }

  migrations.sort((a, b) => a.version.localeCompare(b.version));

  const duplicateVersions = migrations
    .map((migration) => migration.version)
    .filter((version, index, all) => all.indexOf(version) !== index);
  if (duplicateVersions.length > 0) {
    throw new Error(`Duplicate migration versions: ${duplicateVersions.join(', ')}`);
  }

  return migrations;
}

export async function ensureMigrationsTable(db: SqlExecutor): Promise<void> {
  await db.query(`
    create table if not exists schema_migrations (
      version text primary key,
      name text not null,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `);
}

export async function getAppliedMigrations(
  db: SqlExecutor,
): Promise<Map<string, AppliedMigration>> {
  await ensureMigrationsTable(db);
  const result = await db.query<{
    version: string;
    name: string;
    checksum: string;
    applied_at: Date;
  }>('select version, name, checksum, applied_at from schema_migrations order by version');

  return new Map(
    result.rows.map((row) => [
      row.version,
      { version: row.version, name: row.name, checksum: row.checksum, appliedAt: row.applied_at },
    ]),
  );
}

/**
 * Applies every pending migration in version order. Each migration runs inside its own
 * transaction; applied migrations are checksummed so later edits are detected (§28).
 */
export async function migrate(
  db: SqlExecutor,
  options: { dir?: string; log?: (message: string) => void } = {},
): Promise<MigrateResult> {
  const migrations = await loadMigrations(options.dir);
  const log = options.log ?? (() => {});

  await db.query("select pg_advisory_lock(hashtext('portfolio_schema_migrations'))");
  try {
    const applied = await getAppliedMigrations(db);
    const result: MigrateResult = { applied: [], alreadyApplied: [] };

    for (const migration of migrations) {
      const existing = applied.get(migration.version);

      if (existing) {
        if (existing.checksum !== migration.checksum) {
          throw new MigrationDriftError(
            `Migration ${migration.version}_${migration.name} changed after it was applied. ` +
              'Roll it forward with a new migration instead of editing history.',
          );
        }
        result.alreadyApplied.push(migration.version);
        continue;
      }

      await db.query('begin');
      try {
        await db.query(migration.sql);
        await db.query(
          'insert into schema_migrations (version, name, checksum) values ($1, $2, $3)',
          [migration.version, migration.name, migration.checksum],
        );
        await db.query('commit');
      } catch (error) {
        await db.query('rollback');
        throw error;
      }

      result.applied.push(migration.version);
      log(`applied ${migration.version}_${migration.name}`);
    }

    return result;
  } finally {
    await db.query("select pg_advisory_unlock(hashtext('portfolio_schema_migrations'))");
  }
}

/** Drops and recreates the public schema. Destructive: only for local development and tests. */
export async function resetDatabase(db: SqlExecutor): Promise<void> {
  await db.query('drop schema if exists public cascade');
  await db.query('create schema public');
}
