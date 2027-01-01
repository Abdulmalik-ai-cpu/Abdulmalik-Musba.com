import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDatabaseHealth, loadMigrations, resolveMigrationsDir } from '../src';
import { testPool } from './helpers';

const temporaryDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function migrationsDirWith(extra: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'portfolio-migrations-'));
  temporaryDirs.push(dir);
  for (const migration of await loadMigrations()) {
    await writeFile(
      path.join(dir, `${migration.version}_${migration.name}.sql`),
      migration.sql,
      'utf8',
    );
  }
  for (const [name, sql] of Object.entries(extra)) {
    await writeFile(path.join(dir, name), sql, 'utf8');
  }
  return dir;
}

describe('checkDatabaseHealth', () => {
  it('reports a fully migrated database as ready', async () => {
    const pool = testPool();
    try {
      const health = await checkDatabaseHealth(pool);

      expect(health).toMatchObject({
        connected: true,
        ledgerPresent: true,
        pendingMigrations: 0,
        schemaReady: true,
      });
      expect(health.appliedMigrations).toBeGreaterThanOrEqual(14);
    } finally {
      await pool.end();
    }
  });

  it('counts a migration file that the ledger does not record', async () => {
    const dir = await migrationsDirWith({ '9999_pending_probe.sql': '-- not applied yet\n' });
    const pool = testPool();
    try {
      const health = await checkDatabaseHealth(pool, { dir });

      expect(health.pendingMigrations).toBe(1);
      expect(health.schemaReady).toBe(false);
      expect(health.appliedMigrations).toBeGreaterThanOrEqual(14);
    } finally {
      await pool.end();
    }
  });

  it('leaves readiness to the ledger when the migration files are unavailable', async () => {
    const pool = testPool();
    try {
      const health = await checkDatabaseHealth(pool, {
        dir: path.join(tmpdir(), 'portfolio-migrations-missing'),
      });

      expect(health.pendingMigrations).toBeNull();
      expect(health.schemaReady).toBe(true);
    } finally {
      await pool.end();
    }
  });
});

describe('resolveMigrationsDir', () => {
  it('finds the migration files from a nested working directory', () => {
    const dir = resolveMigrationsDir(path.join(process.cwd(), 'apps', 'web'));

    expect(dir.endsWith(path.join('database', 'migrations'))).toBe(true);
  });

  it('keeps the default location when no repository is found above the working directory', () => {
    const dir = resolveMigrationsDir(tmpdir());

    expect(dir).toBe(path.join(tmpdir(), 'database', 'migrations'));
  });
});
