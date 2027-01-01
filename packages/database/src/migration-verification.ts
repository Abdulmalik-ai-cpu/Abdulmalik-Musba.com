import type { MigrationFile } from './migrations';
import type { SqlExecutor } from './sql';

/** The database object an applied migration is expected to leave behind. */
export type MigrationObjectKind =
  'relation' | 'type' | 'function' | 'trigger' | 'constraint' | 'extension' | 'column';

export interface MigrationObject {
  kind: MigrationObjectKind;
  /** `table`/`index`/`view`/`sequence` name, or `table.column` for a column. */
  name: string;
}

/**
 * How much of a migration file the database already reflects.
 *
 * - `applied`: every object the file creates is present, so the file can be recorded as applied.
 * - `pending`: none of them are, so the file still has work to do.
 * - `partial`: some are missing, which means the file was applied by hand and drifted, or was
 *   cut off mid-way. It must be reviewed rather than recorded.
 * - `unverifiable`: the file creates no object this check can look for (documentation only).
 */
export type MigrationCoverage = 'applied' | 'pending' | 'partial' | 'unverifiable';

export interface MigrationInspection {
  version: string;
  name: string;
  coverage: MigrationCoverage;
  total: number;
  present: number;
  missing: MigrationObject[];
}

const CREATE_KINDS: Record<string, MigrationObjectKind> = {
  'unique index': 'relation',
  index: 'relation',
  'materialized view': 'relation',
  table: 'relation',
  view: 'relation',
  sequence: 'relation',
  type: 'type',
  function: 'function',
  trigger: 'trigger',
  extension: 'extension',
};

const CREATE_STATEMENT =
  /\bcreate\s+(?:or\s+replace\s+)?(unique\s+index|index|materialized\s+view|table|view|sequence|type|function|trigger|extension)\s+(?:if\s+not\s+exists\s+)?(?<name>[a-z_"][\w."]*)/gi;

const ADD_CONSTRAINT_STATEMENT =
  /\balter\s+table\s+(?:only\s+)?(?<table>[a-z_"][\w."]*)\s+add\s+constraint\s+(?<name>[a-z_][\w]*)/gi;

// The lookahead keeps `add constraint x` out of the column branch.
const ADD_COLUMN_STATEMENT =
  /\balter\s+table\s+(?:only\s+)?(?<table>[a-z_"][\w."]*)\s+add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(?!constraint\b)(?<name>[a-z_][\w]*)/gi;

function unquote(name: string): string {
  return name.replace(/"/g, '');
}

/** Every database object a migration file says it creates, in file order and without duplicates. */
export function migrationObjects(sql: string): MigrationObject[] {
  const found: MigrationObject[] = [];
  const seen = new Set<string>();
  const add = (object: MigrationObject) => {
    const key = objectKey(object);
    if (seen.has(key)) return;
    seen.add(key);
    found.push(object);
  };

  for (const match of sql.matchAll(CREATE_STATEMENT)) {
    const keyword = match[1]?.toLowerCase().replace(/\s+/g, ' ');
    const name = match.groups?.name;
    const kind = keyword ? CREATE_KINDS[keyword] : undefined;
    if (kind && name) add({ kind, name: unquote(name) });
  }

  for (const match of sql.matchAll(ADD_CONSTRAINT_STATEMENT)) {
    const name = match.groups?.name;
    if (name) add({ kind: 'constraint', name });
  }

  for (const match of sql.matchAll(ADD_COLUMN_STATEMENT)) {
    const table = match.groups?.table;
    const name = match.groups?.name;
    if (table && name) add({ kind: 'column', name: `${unquote(table)}.${name}` });
  }

  return found;
}

const DROP_STATEMENT =
  /\bdrop\s+(type|table|index|view|sequence|function|trigger)\s+(?:if\s+exists\s+)?(?<name>[a-z_"][\w."]*)/gi;

const ALTER_TABLE_STATEMENT =
  /\balter\s+table\s+(?:only\s+)?(?<table>[a-z_"][\w."]*)(?<rest>[^;]*)/gi;

const DROP_CONSTRAINT = /\bdrop\s+constraint\s+(?:if\s+exists\s+)?(?<name>[a-z_][\w]*)/gi;

const DROP_COLUMN = /\bdrop\s+column\s+(?:if\s+exists\s+)?(?<name>[a-z_][\w]*)/gi;

/**
 * Objects a migration file removes. A later migration may drop what an earlier one created
 * (`0010` replaces the `article_status` type), so presence alone would misread those files.
 */
export function migrationDrops(sql: string): MigrationObject[] {
  const found: MigrationObject[] = [];
  const add = (object: MigrationObject) => found.push(object);

  for (const match of sql.matchAll(DROP_STATEMENT)) {
    const keyword = match[1]?.toLowerCase();
    const name = match.groups?.name;
    const kind = keyword ? CREATE_KINDS[keyword] : undefined;
    if (kind && name) add({ kind, name: unquote(name) });
  }

  for (const match of sql.matchAll(ALTER_TABLE_STATEMENT)) {
    const table = match.groups?.table;
    const rest = match.groups?.rest;
    if (!table || !rest) continue;
    for (const constraint of rest.matchAll(DROP_CONSTRAINT)) {
      const name = constraint.groups?.name;
      if (name) add({ kind: 'constraint', name });
    }
    for (const column of rest.matchAll(DROP_COLUMN)) {
      const name = column.groups?.name;
      if (name) add({ kind: 'column', name: `${unquote(table)}.${name}` });
    }
  }

  return found;
}

/**
 * Objects a file is expected to have left behind: what it creates, minus what a later file drops.
 * A dropped object proves nothing about the file, so it must not be required.
 */
export function requiredObjects(files: MigrationFile[], index: number): MigrationObject[] {
  const file = files[index];
  if (!file) return [];

  const replaced = new Set(
    files
      .slice(index + 1)
      .flatMap((later) => migrationDrops(later.sql))
      .map(objectKey),
  );
  return migrationObjects(file.sql).filter((object) => !replaced.has(objectKey(object)));
}

function objectKey(object: MigrationObject): string {
  return `${object.kind}:${object.name}`;
}

/** Names read from the live schema, keyed the same way as `migrationObjects`. */
async function presentObjects(db: SqlExecutor): Promise<Set<string>> {
  const queries: Array<{ kind: MigrationObjectKind; sql: string }> = [
    {
      kind: 'relation',
      sql: `select c.relname as name
              from pg_class c
              join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public'`,
    },
    {
      kind: 'type',
      sql: `select t.typname as name
              from pg_type t
              join pg_namespace n on n.oid = t.typnamespace
             where n.nspname = 'public'`,
    },
    {
      kind: 'function',
      sql: `select p.proname as name
              from pg_proc p
              join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public'`,
    },
    {
      kind: 'trigger',
      sql: 'select tgname as name from pg_trigger where not tgisinternal',
    },
    {
      kind: 'constraint',
      sql: `select conname as name from pg_constraint where connamespace = 'public'::regnamespace`,
    },
    { kind: 'extension', sql: 'select extname as name from pg_extension' },
    {
      kind: 'column',
      sql: `select table_name || '.' || column_name as name
              from information_schema.columns
             where table_schema = 'public'`,
    },
  ];

  const present = new Set<string>();
  for (const query of queries) {
    const result = await db.query<{ name: string }>(query.sql);
    for (const row of result.rows) present.add(`${query.kind}:${row.name}`);
  }
  return present;
}

/**
 * Compares each migration file with the live schema, so a database built by pasting the SQL by
 * hand can be recorded honestly instead of being replayed over its own objects.
 *
 * Objects that a later file drops are not required, and a file whose objects were all dropped
 * later still counts as applied: its effect is visible in the schema the later file produced.
 */
export async function inspectMigrations(
  db: SqlExecutor,
  files: MigrationFile[],
): Promise<MigrationInspection[]> {
  const present = await presentObjects(db);

  return files.map((file, index) => {
    const objects = migrationObjects(file.sql);
    const required = requiredObjects(files, index);
    const missing = required.filter((object) => !present.has(objectKey(object)));
    const presentCount = required.length - missing.length;

    const coverage: MigrationCoverage =
      objects.length === 0
        ? 'unverifiable'
        : missing.length === 0
          ? 'applied'
          : presentCount === 0
            ? 'pending'
            : 'partial';

    return {
      version: file.version,
      name: file.name,
      coverage,
      total: objects.length,
      present: presentCount,
      missing,
    };
  });
}
