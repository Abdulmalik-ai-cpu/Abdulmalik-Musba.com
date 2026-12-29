#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { getServerEnv } from '@portfolio/config';
import { CONTENT_EXPORT_TABLES } from '@portfolio/database';
import { argument, configuredDatabaseUrl, databaseName, flag, run } from './ops-database';

/**
 * Real backup (§45): a custom-format PostgreSQL dump, local media archive when local storage is
 * used, a configuration inventory (names only), and a checksummed manifest. Provider-managed
 * storage is recorded as such; it is never described as copied.
 */
const env = getServerEnv();
if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  process.exit(1);
}

const databaseUrl = configuredDatabaseUrl();
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const output = path.resolve(argument('--out') ?? path.join('backups', stamp));
await mkdir(output, { recursive: true });

const dumpPath = path.join(output, 'database.dump');
console.log(`Writing PostgreSQL backup to ${dumpPath}`);
run('pg_dump', [
  '--format=custom',
  '--no-owner',
  '--no-privileges',
  '--file',
  dumpPath,
  databaseUrl,
]);

const dumpBytes = await readFile(dumpPath);
const dumpSha256 = createHash('sha256').update(dumpBytes).digest('hex');

const client = new Client({ connectionString: databaseUrl });
await client.connect();
let migrations: { version: string; name: string; checksum: string }[] = [];
const counts: Record<string, number> = {};
try {
  const applied = await client.query<{ version: string; name: string; checksum: string }>(
    'select version, name, checksum from schema_migrations order by version',
  );
  migrations = applied.rows;

  for (const table of CONTENT_EXPORT_TABLES) {
    const result = await client.query<{ count: number }>(
      `select count(*)::int as count from ${table}`,
    );
    counts[table] = result.rows[0]?.count ?? 0;
  }
} finally {
  await client.end();
}

const media: { kind: string; archive?: string; detail: string } = {
  kind: 'not-included',
  detail: 'No local media directory exists.',
};
const configuredRoot = path.resolve(process.cwd(), env.STORAGE_LOCAL_ROOT);
const bucket = env.STORAGE_BUCKET;
// The web workspace runs with apps/web as its working directory; the CLI runs at the repo root.
const storageRoot =
  [configuredRoot, path.resolve(process.cwd(), 'apps/web', env.STORAGE_LOCAL_ROOT)].find(
    (candidate) => existsSync(path.join(candidate, bucket)),
  ) ?? configuredRoot;
const bucketPath = path.join(storageRoot, bucket);
if (existsSync(bucketPath)) {
  const archive = path.join(output, 'media.tar.gz');
  run('tar', ['-czf', archive, '-C', storageRoot, bucket]);
  media.kind = 'local-archive';
  media.archive = path.basename(archive);
  media.detail = `Local bucket "${bucket}" archived.`;
} else if (env.NEXT_PUBLIC_SUPABASE_URL) {
  media.kind = 'provider-managed';
  media.detail =
    'Media is held by the configured object-storage provider. Use its native backup/export and verify a restore.';
}

const envExample = await readFile(path.resolve(process.cwd(), '.env.example'), 'utf8').catch(
  () => '',
);
const configurationVariables = envExample
  .split('\n')
  .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=/)?.[1])
  .filter((name): name is string => Boolean(name));

const manifest = {
  format: 'portfolio-backup/v1',
  createdAt: new Date().toISOString(),
  database: {
    name: databaseName(databaseUrl),
    dump: path.basename(dumpPath),
    bytes: (await stat(dumpPath)).size,
    sha256: dumpSha256,
    migrations,
    counts,
  },
  media,
  configuration: {
    source: '.env.example',
    variableNames: configurationVariables,
    note: 'Only variable names are recorded. Secret values are never written to a backup manifest.',
  },
  restore: {
    command: `npm run ops:restore -- --dump ${path.join(output, 'database.dump')} --database <target> --yes`,
    verification: `npm run ops:backup:verify -- --dump ${path.join(output, 'database.dump')} --manifest ${path.join(output, 'manifest.json')}`,
  },
};

await writeFile(path.join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  `Backup complete: ${manifest.database.bytes} bytes, ${migrations.length} migrations, ${media.kind} media.`,
);
console.log(`Manifest: ${path.join(output, 'manifest.json')}`);
if (!flag('--quiet')) {
  console.log('A backup is not reliable until ops:backup:verify has restored it successfully.');
}
