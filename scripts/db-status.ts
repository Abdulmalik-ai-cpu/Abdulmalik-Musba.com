import { getServerEnv } from '@portfolio/config';
import {
  createPool,
  getAppliedMigrations,
  inspectMigrations,
  loadMigrations,
} from '@portfolio/database';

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

  const unrecorded = available.filter((migration) => !applied.has(migration.version));
  if (unrecorded.length > 0) {
    const inspections = await inspectMigrations(pool, unrecorded);
    const alreadyPresent = inspections.filter((inspection) => inspection.coverage === 'applied');
    if (alreadyPresent.length > 0) {
      console.log(
        `\n${alreadyPresent.length} pending file(s) already exist in the database; their SQL was ` +
          'applied outside the runner. Record them instead of replaying them:',
      );
      console.log('  npm run db:baseline            # review');
      console.log('  npm run db:baseline -- --confirm');
    }
    const partial = inspections.filter((inspection) => inspection.coverage === 'partial');
    if (partial.length > 0) {
      console.log(
        `\nPartially present: ${partial.map((inspection) => inspection.version).join(', ')} — ` +
          'review these before migrating; npm run db:baseline explains what is missing.',
      );
    }
  }
} finally {
  await pool.end();
}
