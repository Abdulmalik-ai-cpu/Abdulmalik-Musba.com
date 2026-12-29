import { execFileSync } from 'node:child_process';
import { getServerEnv } from '@portfolio/config';
import { Client } from 'pg';

export function configuredDatabaseUrl(): string {
  const url = getServerEnv().DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
  }
  return url;
}

export function databaseName(connectionString: string): string {
  return new URL(connectionString).pathname.replace(/^\//, '');
}

export function withDatabaseName(connectionString: string, name: string): string {
  const url = new URL(connectionString);
  url.pathname = `/${name}`;
  return url.toString();
}

const SAFE_NAME = /^[a-z][a-z0-9_]{2,62}$/;

export function assertSafeDatabaseName(name: string): void {
  if (!SAFE_NAME.test(name)) {
    throw new Error(`Unsafe database name: ${name}`);
  }
}

async function withAdminClient<T>(
  connectionString: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: withDatabaseName(connectionString, 'postgres') });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

export async function createDatabase(connectionString: string, name: string): Promise<void> {
  assertSafeDatabaseName(name);
  await withAdminClient(connectionString, (client) => client.query(`create database "${name}"`));
}

export async function dropDatabase(connectionString: string, name: string): Promise<void> {
  assertSafeDatabaseName(name);
  await withAdminClient(connectionString, (client) =>
    client.query(`drop database if exists "${name}" with (force)`),
  );
}

export async function countRows(connectionString: string, table: string): Promise<number> {
  assertSafeDatabaseName(table);
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ count: number }>(
      `select count(*)::int as count from ${table}`,
    );
    return result.rows[0]?.count ?? 0;
  } finally {
    await client.end();
  }
}

export function run(command: string, args: string[]): void {
  execFileSync(command, args, { stdio: 'inherit' });
}

export function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function flag(name: string): boolean {
  return process.argv.includes(name);
}
