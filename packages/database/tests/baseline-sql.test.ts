import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createPool,
  inspectMigrations,
  loadMigrations,
  migrate,
  renderBaselineSql,
  requiredObjects,
  type MigrationFile,
} from '../src';
import { testDatabaseUrl } from '../../../tests/test-database';

const generatedAt = '2024-01-01T00:00:00.000Z';

function scriptFor(files: MigrationFile[]): string {
  return renderBaselineSql(files, generatedAt);
}

/** The insert statement that records `version`, from its select to its conflict clause. */
function statementFor(script: string, version: string): string {
  const statements = script.split('insert into schema_migrations');
  const statement = statements.find((candidate) => candidate.includes(`select '${version}'`));
  return statement ?? '';
}

describe('renderBaselineSql', () => {
  it('writes one guarded insert per migration file', async () => {
    const files = await loadMigrations();
    const script = scriptFor(files);

    const inserts = script.match(/insert into schema_migrations \(version, name, checksum\)/g);
    expect(inserts).toHaveLength(files.length);
    expect(script.match(/on conflict \(version\) do nothing;/g)).toHaveLength(files.length);
    for (const file of files) {
      expect(script).toContain(`'${file.version}'`);
      expect(script).toContain(`'${file.checksum}'`);
    }
  });

  it('never creates, alters or drops a table', async () => {
    const script = scriptFor(await loadMigrations());

    const writes = script
      .split('\n')
      .filter((line) => /^(create|alter|drop|truncate)\b/i.test(line.trim()))
      .map((line) => line.trim().split(/\s+/).slice(0, 2).join(' '));

    expect(writes).toEqual(['create table']);
  });

  it('does not require an object that a later migration drops', async () => {
    const files = await loadMigrations();
    const enumerations = requiredObjects(files, 0).map((object) => object.name);

    expect(enumerations).toContain('visibility');
    expect(enumerations).not.toContain('article_status');

    const block = statementFor(scriptFor(files), '0001');
    expect(block).toContain("typname = 'visibility'");
    expect(block).not.toContain('article_status');
  });

  it('records a documentation-only migration only after a later one', async () => {
    const block = statementFor(scriptFor(await loadMigrations()), '0007');

    expect(block).toContain(
      "where exists (select 1 from schema_migrations where version > '0007')",
    );
  });

  it('escapes quotes in a migration name', async () => {
    const script = scriptFor([
      {
        version: '0001',
        name: "owner's schema",
        checksum: 'abc',
        sql: "create table it's (id int)",
      },
    ]);

    expect(script).toContain("'owner''s schema'");
  });
});

function scratchUrl(database: string): string {
  const url = new URL(testDatabaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

async function createScratchDatabase(name: string): Promise<Pool | null> {
  const admin = createPool(scratchUrl('postgres'));
  try {
    await admin.query(`create database "${name}"`);
    return createPool(scratchUrl(name));
  } catch {
    return null;
  } finally {
    await admin.end();
  }
}

async function dropScratchDatabase(name: string): Promise<void> {
  const admin = createPool(scratchUrl('postgres'));
  try {
    await admin.query(`drop database if exists "${name}" with (force)`);
  } finally {
    await admin.end();
  }
}

describe('renderBaselineSql against a schema pasted by hand', () => {
  const name = `portfolio_baseline_${randomUUID().slice(0, 8)}`;
  let pool: Pool | null = null;

  afterAll(async () => {
    if (pool) await pool.end();
    await dropScratchDatabase(name);
  });

  it('records every migration so migrate has nothing left to do', async () => {
    pool = await createScratchDatabase(name);
    if (!pool) {
      console.warn('skipped: this role cannot create databases');
      return;
    }

    const files = await loadMigrations();
    // The paste: every file applied outside the runner, so no ledger exists.
    for (const file of files) await pool.query(file.sql);

    const coverage = (await inspectMigrations(pool, files)).map((entry) => entry.coverage);
    expect(coverage.every((value) => value === 'applied' || value === 'unverifiable')).toBe(true);

    await pool.query(scriptFor(files));

    const recorded = await pool.query<{ count: string }>(
      'select count(*)::text as count from schema_migrations',
    );
    expect(recorded.rows[0]?.count).toBe(String(files.length));

    const result = await migrate(pool);
    expect(result.applied).toEqual([]);
    expect(result.alreadyApplied).toHaveLength(files.length);
  });
});
