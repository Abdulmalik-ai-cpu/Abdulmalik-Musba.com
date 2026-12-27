/**
 * Drops the public schema and re-applies every migration.
 * Destructive: refuses to run against a database whose name does not contain "dev" or "test".
 */
import { getServerEnv } from '@portfolio/config';
import { createPool, migrate, resetDatabase } from '@portfolio/database';

const env = getServerEnv();

if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const databaseName = new URL(env.DATABASE_URL).pathname.replace(/^\//, '');

if (!/(dev|test)/.test(databaseName)) {
  console.error(
    `Refusing to reset "${databaseName}": only databases named with dev or test may be reset.`,
  );
  process.exit(1);
}

if (!process.argv.includes('--yes')) {
  console.error(`This will destroy all data in "${databaseName}". Re-run with --yes to confirm.`);
  process.exit(1);
}

const pool = createPool(env.DATABASE_URL);

try {
  await resetDatabase(pool);
  const result = await migrate(pool, { log: (message) => console.log(message) });
  console.log(`Database "${databaseName}" reset: ${result.applied.length} migrations applied.`);
} finally {
  await pool.end();
}
