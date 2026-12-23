#!/usr/bin/env node
// Regenerates supabase-schema.sql from prisma/migrations/*/migration.sql.
//
// The migration files are idempotent, so the generated script is safe to run
// repeatedly, and the Prisma history rows carry the SHA-256 checksum of each
// committed migration so a later `pnpm db:deploy` sees the database as current.
// Run `pnpm db:schema:build` after adding or editing a migration.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const migrationsDir = join(root, 'prisma', 'migrations');
const outFile = join(root, 'supabase-schema.sql');

const migrations = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
  .map((name) => {
    const raw = readFileSync(join(migrationsDir, name, 'migration.sql'), 'utf8');
    return {
      name,
      sql: raw.trimEnd(),
      // Prisma hashes the raw file bytes, including the trailing newline.
      checksum: createHash('sha256').update(raw).digest('hex'),
    };
  });

const historyUuid = (index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;

const header = `-- ===========================================================================
-- Abdulmalik-Musba.com - full schema for a Supabase (PostgreSQL) database
-- Generated from the committed Prisma migrations, in chronological order.
--
-- GENERATED FILE. Do not edit by hand: run \`pnpm db:schema:build\` instead.
--
-- Safe to run on an empty database AND on a database that already has the
-- schema: every statement is idempotent, and the migration history rows are
-- only inserted when missing. Use it to bootstrap a fresh database or to
-- re-apply the schema during a reset.
--
-- After this script, Prisma's history table holds the exact checksums of the
-- committed migration files, so a later \`pnpm db:deploy\` reports
-- "Database schema is up to date!" instead of re-applying them.
--
-- Needs no extensions and no superuser privileges: the migration history rows
-- use fixed UUIDs so the script runs on any PostgreSQL 13+ instance.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Prisma migration history table (identical shape to \`prisma migrate\`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                  VARCHAR(36)  NOT NULL,
    "checksum"            VARCHAR(64)  NOT NULL,
    "finished_at"         TIMESTAMPTZ,
    "migration_name"      VARCHAR(255) NOT NULL,
    "logs"                TEXT,
    "rolled_back_at"      TIMESTAMPTZ,
    "started_at"          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER      NOT NULL DEFAULT 0,
    CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
);
`;

const sections = migrations
  .map(
    (migration, index) => `
-- ---------------------------------------------------------------------------
-- Migration ${index + 1}/${migrations.length}  ${migration.name}
-- ---------------------------------------------------------------------------
${migration.sql}
`,
  )
  .join('\n');

const historyValues = migrations
  .map(
    (migration, index) =>
      `  ('${historyUuid(index)}','${migration.checksum}',now(),'${migration.name}',NULL,NULL,now(),1)`,
  )
  .join(',\n');

const footer = `
-- ---------------------------------------------------------------------------
-- Record the migrations in Prisma's history (insert only when missing, so the
-- script stays re-runnable), then keep existing checksums in sync.
-- ---------------------------------------------------------------------------
INSERT INTO "_prisma_migrations"
  ("id","checksum","finished_at","migration_name","logs","rolled_back_at","started_at","applied_steps_count")
SELECT v."id",
       v."checksum",
       v."finished_at"::timestamptz,
       v."migration_name",
       v."logs"::text,
       v."rolled_back_at"::timestamptz,
       v."started_at"::timestamptz,
       v."applied_steps_count"::integer
FROM (VALUES
${historyValues}
) AS v("id","checksum","finished_at","migration_name","logs","rolled_back_at","started_at","applied_steps_count")
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" m WHERE m."migration_name" = v."migration_name"
);

UPDATE "_prisma_migrations" AS m
SET "checksum" = v."checksum"
FROM (VALUES
${migrations.map((m) => `  ('${m.name}','${m.checksum}')`).join(',\n')}
) AS v("migration_name","checksum")
WHERE m."migration_name" = v."migration_name" AND m."checksum" <> v."checksum";
`;

writeFileSync(outFile, `${header}${sections}${footer}`, 'utf8');
console.log(`Wrote ${migrations.length} migrations to supabase-schema.sql`);
for (const migration of migrations) {
  console.log(`  ${migration.name}  ${migration.checksum}`);
}
