import { getServerEnv } from '@portfolio/config';
import { createPool } from '@portfolio/database';
import {
  createSupabaseAuthProvider,
  decodeEncryptionKey,
  type AuthServiceOptions,
  type SupabaseAuthProvider,
} from '@portfolio/security';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

/**
 * Shared helpers for the owner-run authentication CLI (§114). These commands are the only way to
 * bootstrap an account, mint a recovery token or clear a lost second factor; none of them is
 * reachable over HTTP.
 */
export interface CliArgs {
  flags: Map<string, string>;
  switches: Set<string>;
}

export function parseArgs(argv: string[]): CliArgs {
  const flags = new Map<string, string>();
  const switches = new Set<string>();

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]!;
    if (!token.startsWith('--')) continue;
    const name = token.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      flags.set(name, next);
      index += 1;
    } else {
      switches.add(name);
    }
  }

  return { flags, switches };
}

export function requireFlag(args: CliArgs, name: string): string {
  const value = args.flags.get(name);
  if (!value) {
    console.error(`Missing required option --${name}`);
    process.exit(1);
  }
  return value;
}

export interface CliContext {
  pool: Pool;
  options: AuthServiceOptions;
}

export function createCliContext(): CliContext {
  const env = getServerEnv();
  if (!env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env.local first.');
    process.exit(1);
  }

  const pool = createPool(env.DATABASE_URL);

  return {
    pool,
    options: {
      db: pool,
      encryptionKey: env.AUTH_ENCRYPTION_KEY ? decodeEncryptionKey(env.AUTH_ENCRYPTION_KEY) : null,
      identifierSalt: env.ADMIN_IDENTIFIER_SALT ?? env.SITE_NAME,
      issuer: env.SITE_NAME,
    },
  };
}

/** Builds the server-only Supabase Auth client without opening a PostgreSQL connection. */
export function createSupabaseAuthContext(): SupabaseAuthProvider {
  const env = getServerEnv();
  const url = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;

  if (!url) {
    console.error('SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) is not set.');
    process.exit(1);
  }
  if (!env.SUPABASE_SECRET_KEY) {
    console.error('SUPABASE_SECRET_KEY is not set. It must stay server-side.');
    process.exit(1);
  }

  return createSupabaseAuthProvider({ url, secretKey: env.SUPABASE_SECRET_KEY });
}

/** A password the operator never has to invent; printed once and never stored in clear. */
export function generatePassword(): string {
  return `${randomBytes(18).toString('base64url')}-${randomBytes(6).toString('hex')}`;
}

export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8').trim();
}
