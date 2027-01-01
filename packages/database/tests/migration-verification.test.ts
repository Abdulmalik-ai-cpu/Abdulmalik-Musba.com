import { afterEach, describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { inspectMigrations, loadMigrations, migrationDrops, migrationObjects } from '../src';
import { testPool } from './helpers';

const pools: Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.end()));
});

function openPool(): Pool {
  const pool = testPool();
  pools.push(pool);
  return pool;
}

function only<T>(items: T[]): T {
  const [item] = items;
  if (item === undefined) throw new Error('expected one result');
  return item;
}

async function fileFor(version: string) {
  const file = (await loadMigrations()).find((migration) => migration.version === version);
  if (!file) throw new Error(`No migration ${version}`);
  return file;
}

describe('migrationObjects', () => {
  it('finds enum types and tables', async () => {
    const objects = migrationObjects((await fileFor('0001')).sql);

    expect(objects).toContainEqual({ kind: 'type', name: 'visibility' });
  });

  it('finds tables, indexes and triggers', async () => {
    const objects = migrationObjects((await fileFor('0002')).sql);

    expect(objects).toContainEqual({ kind: 'relation', name: 'media_asset' });
    expect(objects).toContainEqual({ kind: 'trigger', name: 'media_asset_set_updated_at' });
    expect(
      objects.some((object) => object.kind === 'relation' && object.name.includes('_idx')),
    ).toBe(true);
  });

  it('finds a column added by alter table and not the constraint branch beside it', async () => {
    const objects = migrationObjects((await fileFor('0014')).sql);

    expect(objects).toContainEqual({ kind: 'column', name: 'admin_user.auth_user_id' });
    expect(objects).toContainEqual({ kind: 'constraint', name: 'admin_user_identity_present' });
    expect(
      objects.some((object) => object.kind === 'column' && object.name.includes('constraint')),
    ).toBe(false);
  });

  it('finds objects that a migration replaces', async () => {
    const drops = migrationDrops((await fileFor('0010')).sql);

    expect(drops).toContainEqual({ kind: 'type', name: 'article_status' });
    expect(drops).toContainEqual({ kind: 'relation', name: 'article_public_listing_idx' });
    expect(drops).toContainEqual({ kind: 'constraint', name: 'article_published_requires_time' });
  });

  it('reports nothing for a documentation-only migration', async () => {
    expect(migrationObjects((await fileFor('0007')).sql)).toEqual([]);
  });
});

describe('inspectMigrations', () => {
  it('finds every file applied against the migrated test database', async () => {
    const inspections = await inspectMigrations(openPool(), await loadMigrations());

    expect(inspections).toHaveLength(14);
    expect(inspections.filter((inspection) => inspection.coverage === 'partial')).toEqual([]);
    const verifiable = inspections.filter((inspection) => inspection.coverage !== 'unverifiable');
    expect(verifiable.every((inspection) => inspection.coverage === 'applied')).toBe(true);
    expect(inspections.find((inspection) => inspection.version === '0007')?.coverage).toBe(
      'unverifiable',
    );
  });

  it('does not require an object that a later file drops', async () => {
    const pool = openPool();
    const enumerations = await fileFor('0001');

    const alone = only(await inspectMigrations(pool, [enumerations]));
    const withLater = only(await inspectMigrations(pool, [enumerations, await fileFor('0010')]));

    expect(alone.coverage).toBe('partial');
    expect(alone.missing).toContainEqual({ kind: 'type', name: 'article_status' });
    expect(withLater.coverage).toBe('applied');
  });

  it('calls a file partial when one of its objects is missing', async () => {
    const pool = openPool();
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('drop table taxonomy_term cascade');

      const inspection = only(await inspectMigrations(client, [await fileFor('0011')]));

      expect(inspection.coverage).toBe('partial');
      expect(inspection.missing).toContainEqual({ kind: 'relation', name: 'taxonomy_term' });
      expect(inspection.present).toBeGreaterThan(0);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });

  it('calls a file pending when none of its objects exist', async () => {
    const pool = openPool();
    const notYet = {
      version: '9999',
      name: 'not_yet',
      sql: 'create table definitely_absent_table (id uuid primary key);\n',
      checksum: 'unknown',
    };

    const inspection = only(await inspectMigrations(pool, [notYet]));

    expect(inspection.coverage).toBe('pending');
    expect(inspection.missing).toEqual([{ kind: 'relation', name: 'definitely_absent_table' }]);
  });
});
