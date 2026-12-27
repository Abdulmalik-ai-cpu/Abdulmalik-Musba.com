import { createPool, migrate, resetDatabase } from '@portfolio/database';
import { testDatabaseUrl } from './test-database';

export default async function setup(): Promise<void> {
  const pool = createPool(testDatabaseUrl());
  try {
    await resetDatabase(pool);
    await migrate(pool);
  } finally {
    await pool.end();
  }
}
