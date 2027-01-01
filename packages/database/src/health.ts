import { getServerEnv } from '@portfolio/config';
import { getAppliedMigrations, loadMigrations } from './migrations';
import type { MigrationFile } from './migrations';
import type { SqlExecutor } from './sql';

export interface DatabaseHealth {
  connected: boolean;
  schemaReady: boolean;
  /** False when `schema_migrations` is missing: the runner has never touched this database. */
  ledgerPresent: boolean;
  appliedMigrations: number;
  /** Repository migrations the ledger does not record; null when the files cannot be read. */
  pendingMigrations: number | null;
}

/** The migration files ship with the image; a missing directory is reported as unknown, not fatal. */
async function readMigrationFiles(dir?: string): Promise<MigrationFile[] | null> {
  try {
    return await loadMigrations(dir);
  } catch {
    return null;
  }
}

/**
 * Real connectivity and schema state, never a fabricated status (§4, §67, §131).
 * Readiness means the ledger exists and every migration in the repository is recorded in it.
 */
export async function checkDatabaseHealth(
  db: SqlExecutor,
  options: { dir?: string } = {},
): Promise<DatabaseHealth> {
  await db.query('select 1');

  const table = await db.query<{ table: string | null }>(
    "select to_regclass('public.schema_migrations')::text as table",
  );
  const files = await readMigrationFiles(options.dir);

  if (!table.rows[0]?.table) {
    return {
      connected: true,
      schemaReady: false,
      ledgerPresent: false,
      appliedMigrations: 0,
      pendingMigrations: files ? files.length : null,
    };
  }

  const applied = await getAppliedMigrations(db);
  const pendingMigrations = files
    ? files.filter((migration) => !applied.has(migration.version)).length
    : null;

  return {
    connected: true,
    ledgerPresent: true,
    appliedMigrations: applied.size,
    pendingMigrations,
    schemaReady: applied.size > 0 && (pendingMigrations === null || pendingMigrations === 0),
  };
}

export function isDatabaseConfigured(): boolean {
  return getServerEnv().DATABASE_URL !== undefined;
}
