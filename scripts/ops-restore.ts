#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { getServerEnv } from '@portfolio/config';
import { argument, configuredDatabaseUrl, flag, withDatabaseName, run } from './ops-database';

/**
 * Restores a custom-format dump into an existing database (§45). The command is deliberately
 * blunt: it refuses a production-looking name unless --allow-production is supplied.
 */
const dump = argument('--dump');
const target = argument('--database');

if (!dump || !target) {
  console.error('Usage: npm run ops:restore -- --dump <file> --database <name> --yes');
  process.exit(1);
}
if (!existsSync(dump)) {
  console.error(`Backup file does not exist: ${dump}`);
  process.exit(1);
}
if (!flag('--yes')) {
  console.error('Restore replaces data. Re-run with --yes to confirm.');
  process.exit(1);
}
if (!/(dev|test|restore)/.test(target) && !flag('--allow-production')) {
  console.error(
    `Refusing to restore into "${target}": use a dev/test/restore name, or pass --allow-production deliberately.`,
  );
  process.exit(1);
}

if (!getServerEnv().DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const targetUrl = withDatabaseName(configuredDatabaseUrl(), target);
console.log(`Restoring ${dump} into ${target}`);
run('pg_restore', [
  '--clean',
  '--if-exists',
  '--no-owner',
  '--no-privileges',
  '--dbname',
  targetUrl,
  dump,
]);

const client = new Client({ connectionString: targetUrl });
await client.connect();
try {
  const migrations = await client.query<{ count: number }>(
    'select count(*)::int as count from schema_migrations',
  );
  const identity = await client.query<{ count: number }>(
    'select count(*)::int as count from person',
  );
  console.log(
    `Restore complete: ${migrations.rows[0]?.count ?? 0} migrations applied, ${identity.rows[0]?.count ?? 0} identity row(s).`,
  );
} finally {
  await client.end();
}

const manifest = argument('--manifest');
if (manifest) {
  const parsed = JSON.parse(await readFile(manifest, 'utf8')) as {
    database?: { counts?: Record<string, number> };
  };
  if (parsed.database?.counts) {
    console.log(
      'Manifest counts are available for ops:backup:verify; run that command to compare them.',
    );
  }
}
