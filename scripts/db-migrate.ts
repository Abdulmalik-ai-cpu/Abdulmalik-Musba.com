import { getServerEnv } from '@portfolio/config';
import { createPool, migrate } from '@portfolio/database';

const env = getServerEnv();

if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const pool = createPool(env.DATABASE_URL);

try {
  const result = await migrate(pool, { log: (message) => console.log(message) });
  console.log(
    `Migrations complete: ${result.applied.length} applied, ${result.alreadyApplied.length} already applied.`,
  );
} finally {
  await pool.end();
}
