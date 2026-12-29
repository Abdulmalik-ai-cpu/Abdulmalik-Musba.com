#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { getServerEnv } from '@portfolio/config';
import {
  argument,
  configuredDatabaseUrl,
  createDatabase,
  dropDatabase,
  withDatabaseName,
  run,
} from './ops-database';

/**
 * Restore verification (§45). Creates a disposable database, restores the dump, compares
 * schema and content counts with the manifest, then drops the disposable database. This is the
 * proof that a backup can actually be used.
 */
const dump = argument('--dump');
if (!dump || !existsSync(dump)) {
  console.error('Usage: npm run ops:backup:verify -- --dump <file> [--manifest <file>]');
  process.exit(1);
}
if (!getServerEnv().DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const manifestPath = argument('--manifest');
const manifest = manifestPath
  ? (JSON.parse(await readFile(manifestPath, 'utf8')) as {
      database?: { counts?: Record<string, number>; migrations?: unknown[] };
    })
  : null;

const baseUrl = configuredDatabaseUrl();
const scratch = `portfolio_restore_${Date.now()}`;
let created = false;

try {
  await createDatabase(baseUrl, scratch);
  created = true;
  console.log(`Created disposable database ${scratch}`);

  run('pg_restore', [
    '--no-owner',
    '--no-privileges',
    '--dbname',
    withDatabaseName(baseUrl, scratch),
    dump,
  ]);

  const client = new Client({ connectionString: withDatabaseName(baseUrl, scratch) });
  await client.connect();
  try {
    const required = ['person', 'project', 'page', 'revision', 'schema_migrations'];
    for (const table of required) {
      const result = await client.query<{ table: string | null }>(
        'select to_regclass($1)::text as table',
        [`public.${table}`],
      );
      if (!result.rows[0]?.table) throw new Error(`Restored database is missing ${table}`);
    }

    const migrationCount = await client.query<{ count: number }>(
      'select count(*)::int as count from schema_migrations',
    );
    const applied = migrationCount.rows[0]?.count ?? 0;
    if (applied < 13) throw new Error(`Only ${applied} migrations found after restore`);

    const counts = manifest?.database?.counts;
    if (counts) {
      for (const [table, expected] of Object.entries(counts)) {
        const result = await client.query<{ count: number }>(
          `select count(*)::int as count from ${table}`,
        );
        const actual = result.rows[0]?.count ?? 0;
        if (actual !== expected) {
          throw new Error(`Count mismatch for ${table}: expected ${expected}, found ${actual}`);
        }
      }
    }

    console.log(
      `Restore verified: ${applied} migrations, ${required.length} required tables, ${counts ? Object.keys(counts).length : 0} content counts matched.`,
    );
  } finally {
    await client.end();
  }
} finally {
  if (created) {
    await dropDatabase(baseUrl, scratch);
    console.log(`Dropped disposable database ${scratch}`);
  }
}
