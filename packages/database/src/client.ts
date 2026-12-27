import { getServerEnv } from '@portfolio/config';
import { Pool, types } from 'pg';

// Keep DATE columns as ISO strings (YYYY-MM-DD); the domain never uses JS Date for calendar dates.
types.setTypeParser(types.builtins.DATE, (value: string) => value);

export class DatabaseNotConfiguredError extends Error {
  override name = 'DatabaseNotConfiguredError';
}

export function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 5,
    application_name: 'portfolio',
    idleTimeoutMillis: 300_000,
    connectionTimeoutMillis: 10_000,
  });
}

const globalForDatabase = globalThis as unknown as { portfolioPool?: Pool };

/**
 * Server-only connection pool. Nothing in this module may be imported by a client component:
 * the public website reads through the repository layer, never through a browser client (§119).
 */
export function getDefaultPool(): Pool {
  if (globalForDatabase.portfolioPool) return globalForDatabase.portfolioPool;

  const env = getServerEnv();
  if (!env.DATABASE_URL) {
    throw new DatabaseNotConfiguredError(
      'DATABASE_URL is not configured. Set it in .env.local (see .env.example).',
    );
  }

  globalForDatabase.portfolioPool = createPool(env.DATABASE_URL);
  return globalForDatabase.portfolioPool;
}
