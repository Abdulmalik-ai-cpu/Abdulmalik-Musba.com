#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { exportContent, getDefaultPool } from '@portfolio/database';
import { getServerEnv } from '@portfolio/config';
import { argument } from './ops-database';

/** Portable owner copy without the admin UI (§69, §70). */
const env = getServerEnv();
if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const output = path.resolve(
  argument('--out') ??
    path.join('exports', `portfolio-export-${new Date().toISOString().slice(0, 10)}.json`),
);
await mkdir(path.dirname(output), { recursive: true });

const db = getDefaultPool();
const exported = await exportContent(db);
await db.end();
await writeFile(output, `${JSON.stringify(exported, null, 2)}\n`);

const rows = Object.values(exported.counts).reduce((total, count) => total + count, 0);
console.log(
  `Exported ${rows} rows from ${Object.keys(exported.counts).length} tables to ${output}`,
);
