import { getServerEnv } from '@portfolio/config';
import { createPool, getAppliedMigrations, loadMigrations } from '@portfolio/database';

const env = getServerEnv();

if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const pool = createPool(env.DATABASE_URL);

try {
  const applied = await getAppliedMigrations(pool);
  const available = await loadMigrations();

  for (const migration of available) {
    const record = applied.get(migration.version);
    console.log(
      `${record ? 'applied' : 'pending'}  ${migration.version}_${migration.name}` +
        (record ? `  ${record.appliedAt.toISOString()}` : ''),
    );
  }

  const unknown = [...applied.keys()].filter(
    (version) => !available.some((migration) => migration.version === version),
  );
  if (unknown.length > 0) {
    console.log(`\nApplied but missing from the repository: ${unknown.join(', ')}`);
  }
} finally {
  await pool.end();
}
