import { getServerEnv } from '@portfolio/config';
import { getAppliedMigrations } from './migrations';
import type { SqlExecutor } from './sql';

export interface DatabaseHealth {
  connected: boolean;
  schemaReady: boolean;
  appliedMigrations: number;
}

/**
 * Real connectivity and schema state, never a fabricated status (§4, §67, §131).
 * Pending-file detection belongs to `npm run db:status`, which has the repository on disk.
 */
export async function checkDatabaseHealth(db: SqlExecutor): Promise<DatabaseHealth> {
  await db.query('select 1');

  const table = await db.query<{ table: string | null }>(
    "select to_regclass('public.schema_migrations')::text as table",
  );

  if (!table.rows[0]?.table) {
    return { connected: true, schemaReady: false, appliedMigrations: 0 };
  }

  const applied = await getAppliedMigrations(db);
  return { connected: true, schemaReady: applied.size > 0, appliedMigrations: applied.size };
}

export function isDatabaseConfigured(): boolean {
  return getServerEnv().DATABASE_URL !== undefined;
}
