import { getServerEnv } from '@portfolio/config';
import {
  createPool,
  ensureMigrationsTable,
  getAppliedMigrations,
  inspectMigrations,
  loadMigrations,
  renderBaselineSql,
  type MigrationInspection,
} from '@portfolio/database';

/**
 * Records migrations that a database already contains because its SQL was pasted in by hand.
 * Without this, `db:migrate` replays `0001` over existing types and fails with 42710.
 *
 * It only ever writes bookkeeping rows, and only for files the schema says are already applied.
 */
const args = process.argv.slice(2);
const confirm = args.includes('--confirm');
const printSql = args.includes('--print-sql');
const throughIndex = args.indexOf('--through');
const through = throughIndex >= 0 ? args[throughIndex + 1] : undefined;

const selectFiles = async () => {
  const files = (await loadMigrations()).filter(
    (file) => through === undefined || file.version <= through,
  );
  if (files.length === 0) {
    console.error(`No migration files matched --through ${through}.`);
    process.exit(1);
  }
  return files;
};

// Offline mode for databases the owner can only reach through the Supabase SQL editor.
if (printSql) {
  process.stdout.write(renderBaselineSql(await selectFiles(), new Date().toISOString()));
  process.exit(0);
}

const env = getServerEnv();

if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const pool = createPool(env.DATABASE_URL);

type Action = 'recorded' | 'record' | 'pending' | 'blocked';

/**
 * A file with no verifiable object (comments only) is recorded once any later file is in place:
 * the schema has moved past it, and replaying it would fail wherever a later file dropped what it
 * comments on — `0007` annotates the `article_status` type that `0010` removes.
 */
function decide(
  inspection: MigrationInspection,
  later: MigrationInspection[],
  recorded: Set<string>,
): Action {
  if (recorded.has(inspection.version)) return 'recorded';
  if (inspection.coverage === 'applied') return 'record';
  if (inspection.coverage === 'pending') return 'pending';
  if (inspection.coverage === 'partial') return 'blocked';

  const laterInPlace = later.some(
    (candidate) => recorded.has(candidate.version) || candidate.coverage === 'applied',
  );
  return laterInPlace ? 'record' : 'pending';
}

function describe(inspection: MigrationInspection): string {
  const label = `${inspection.version}_${inspection.name}`;
  if (inspection.total === 0) return label;
  return `${label}  ${inspection.present}/${inspection.total} objects present`;
}

try {
  await ensureMigrationsTable(pool);
  const recorded = await getAppliedMigrations(pool);
  const files = await selectFiles();

  const inspections = await inspectMigrations(pool, files);
  const decisions = inspections.map((inspection, index) => ({
    inspection,
    action: decide(inspection, inspections.slice(index + 1), new Set(recorded.keys())),
  }));

  for (const { inspection, action } of decisions) {
    const reason =
      action === 'recorded'
        ? 'already in the ledger'
        : action === 'record'
          ? inspection.total === 0
            ? 'comments only, a later migration is already in place'
            : 'every object is present'
          : action === 'pending'
            ? inspection.total === 0
              ? 'comments only, no later migration is in place yet'
              : 'no objects present yet'
            : `partly present; missing ${inspection.missing
                .slice(0, 3)
                .map((object) => `${object.kind} ${object.name}`)
                .join(', ')}${inspection.missing.length > 3 ? ', …' : ''}`;
    console.log(`${action.padEnd(9)} ${describe(inspection)}  — ${reason}`);
  }

  const blocked = decisions.filter((entry) => entry.action === 'blocked');
  const recordable = decisions.filter((entry) => entry.action === 'record');
  const pending = decisions.filter((entry) => entry.action === 'pending');

  if (blocked.length > 0) {
    console.error(
      `\n${blocked.length} migration file(s) are only partly present. Nothing recorded.`,
    );
    console.error(
      'The SQL was probably pasted from an older copy of the file, or was cut off. Apply the ' +
        'missing objects by hand, or drop the table and re-run `npm run db:migrate`, then try again.',
    );
    process.exitCode = 1;
  } else if (!confirm) {
    console.log(
      `\nDry run: ${recordable.length} file(s) can be recorded, ${pending.length} still pending.`,
    );
    console.log('Re-run with --confirm to record them: npm run db:baseline -- --confirm');
  } else {
    for (const { inspection } of recordable) {
      const file = files.find((candidate) => candidate.version === inspection.version);
      if (!file) continue;
      await pool.query(
        'insert into schema_migrations (version, name, checksum) values ($1, $2, $3) ' +
          'on conflict (version) do nothing',
        [file.version, file.name, file.checksum],
      );
    }
    console.log(
      recordable.length > 0
        ? `\nRecorded ${recordable.length} migration(s) as applied.`
        : '\nNothing to record: the ledger already matches the database.',
    );
  }

  if (blocked.length === 0 && pending.length > 0) {
    console.log(
      `\nNext: npm run db:migrate — it applies the ${pending.length} file(s) that are still missing.`,
    );
  }
} finally {
  await pool.end();
}
