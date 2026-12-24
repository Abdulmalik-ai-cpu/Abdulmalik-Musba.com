import { randomBytes } from 'node:crypto';

/**
 * Rules and constants shared by the seed/reset workflow that need no database.
 * Kept free of Prisma and of any I/O so they can be unit-tested.
 */

export const MIGRATIONS_TABLE = '_prisma_migrations';

/** Matches auth.service.ts: bcrypt with cost 12. */
export const BCRYPT_ROUNDS = 12;

/** Matches loginSchema / changePasswordSchema in packages/validation. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

/** 18 bytes -> 24 base64url characters, inside [PASSWORD_MIN, PASSWORD_MAX]. */
export const GENERATED_PASSWORD_BYTES = 18;

/** §6 — exactly one SUPER_ADMIN, enforced by a partial unique index. */
export const EXPECTED_SUPER_ADMINS = 1;

export const DEFAULT_ADMIN_EMAIL = 'admin@abdulmalik-musba.com';

export const LOCAL_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  '0.0.0.0',
  'host.docker.internal',
]);

// Bootstrap values taken verbatim from the pre-existing seed implementation.
export const DEFAULT_SITE_SETTING = {
  id: 'default',
  siteName: 'Abdulmalik Musba',
  tagline: 'Personal Portfolio & Digital Legacy Platform',
  footerText: '© {year} Abdulmalik Musba. Built for a lifetime of work.',
  theme: 'dark',
} as const;

export const DEFAULT_SEO_CONFIG = {
  id: 'default',
  siteTitle: 'Abdulmalik Musba — Personal Portfolio',
  description:
    'Personal portfolio, research, projects, publications, and writing by Abdulmalik Musba.',
  keywords: ['portfolio', 'research', 'engineering', 'writing'],
} as const;

export const DEFAULT_NAV_ITEMS = [
  { label: 'Home', href: '/', order: 0 },
  { label: 'About', href: '/about', order: 1 },
  { label: 'Education', href: '/education', order: 2 },
  { label: 'Experience', href: '/experience', order: 3 },
  { label: 'Research', href: '/research', order: 4 },
  { label: 'Projects', href: '/projects', order: 5 },
  { label: 'Publications', href: '/publications', order: 6 },
  { label: 'Skills', href: '/skills', order: 7 },
  { label: 'Achievements', href: '/achievements', order: 8 },
  { label: 'Articles', href: '/articles', order: 9 },
  { label: 'Contact', href: '/contact', order: 10 },
] as const;

export interface ResetOptions {
  reset: boolean;
  dryRun: boolean;
  help: boolean;
  confirm?: string;
}

export interface DatabaseTarget {
  host: string;
  database: string;
  isLocal: boolean;
  /** Human-readable reasons why this target is treated as production-like. */
  productionSignals: string[];
  requiresConfirmation: boolean;
}

export interface AdminPasswordResolution {
  password: string;
  /** True when this run generated the password, so it is not stored anywhere yet. */
  generated: boolean;
}

/** Thrown for expected, user-facing aborts; callers print the message only. */
export class ResetAborted extends Error {}

function parseBooleanEnv(value: string | undefined): boolean {
  if (value === undefined) return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== '' && normalized !== '0' && normalized !== 'false';
}

export function parseResetArgs(argv: string[]): ResetOptions {
  const options: ResetOptions = { reset: false, dryRun: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      // pnpm forwards the argument separator on some versions; it carries no meaning here.
      continue;
    } else if (arg === '--reset') {
      options.reset = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--confirm') {
      options.confirm = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--confirm=')) {
      options.confirm = arg.slice('--confirm='.length);
    } else {
      throw new ResetAborted(`Unknown argument: ${arg}. Run with --help for usage.`);
    }
  }

  if (options.dryRun && !options.reset) {
    throw new ResetAborted('--dry-run only applies to --reset.');
  }
  if (options.confirm !== undefined && !options.reset) {
    throw new ResetAborted('--confirm only applies to --reset.');
  }
  return options;
}

export function classifyTarget(
  databaseUrl: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): DatabaseTarget {
  if (!databaseUrl) {
    throw new ResetAborted(
      'DATABASE_URL is not set. Point it at a database before seeding (see .env.example).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new ResetAborted('DATABASE_URL is not a valid URL.');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new ResetAborted(`DATABASE_URL must be postgresql://, got ${parsed.protocol}`);
  }

  const host = parsed.hostname.toLowerCase();
  const database = parsed.pathname.replace(/^\/+/, '') || '(default)';
  const isLocal = LOCAL_HOSTS.has(host) || host.endsWith('.localhost');

  const productionSignals: string[] = [];
  if (!isLocal) productionSignals.push('database host is not local');
  if (env.NODE_ENV === 'production') productionSignals.push('NODE_ENV=production');
  if (env.RAILWAY_ENVIRONMENT !== undefined) productionSignals.push('RAILWAY_ENVIRONMENT is set');
  if (parseBooleanEnv(env.CI)) productionSignals.push('CI is set (non-interactive)');
  if (/(^|\.)supabase\.(co|com|net)$/.test(host) || /pooler\.supabase\.com$/.test(host)) {
    productionSignals.push('host is a Supabase endpoint');
  }

  return {
    host,
    database,
    isLocal,
    productionSignals,
    requiresConfirmation: productionSignals.length > 0,
  };
}

/** The confirmation token is the database host, compared case-insensitively. */
export function confirmationMatches(host: string, provided: string | undefined): boolean {
  if (provided === undefined) return false;
  return provided.trim().toLowerCase() === host.trim().toLowerCase();
}

export function quoteIdentifier(name: string): string {
  return `"public"."${name.replace(/"/g, '""')}"`;
}

export function buildTruncateSql(tables: string[]): string {
  if (tables.length === 0) {
    throw new ResetAborted('Refusing to build an empty TRUNCATE statement.');
  }
  return `TRUNCATE TABLE ${tables.map(quoteIdentifier).join(', ')} RESTART IDENTITY CASCADE`;
}

/** Removes credentials from a connection string before it reaches a log line. */
export function maskDatabaseUrl(databaseUrl: string | undefined): string {
  if (!databaseUrl) return '(DATABASE_URL unset)';
  return databaseUrl.replace(/^(postgres(?:ql)?:\/\/[^:/@]+):[^@]*@/, '$1:***@');
}

/**
 * Tables declared by prisma/schema.prisma (Prisma uses the model name as the
 * table name). Implicit many-to-many join tables are recognised separately.
 */
export function loadKnownTables(schemaText: string): Set<string> {
  const known = new Set<string>();
  for (const match of schemaText.matchAll(/^\s*model\s+(\w+)\s*\{/gm)) {
    known.add(match[1]);
  }
  return known;
}

export function isImplicitJoinTable(table: string): boolean {
  return /^_[A-Za-z]+To[A-Za-z]+$/.test(table);
}

/**
 * Surfaces the database's own message (e.g. "violates check constraint X") and
 * drops driver row dumps, which can contain password hashes.
 */
export function describeDbError(error: unknown): string {
  const raw = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);

  const dbMessage = /message: "((?:[^"\\]|\\.)*)"/.exec(raw);
  if (dbMessage) {
    return dbMessage[1].replace(/\\"/g, '"').slice(0, 300);
  }

  const firstLine = raw
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return (firstLine ?? 'unknown database error').slice(0, 300);
}

/**
 * Connection errors arrive from Prisma as multi-line blobs whose first line is
 * boilerplate. Surface the actionable line instead, never the URL.
 */
export function describeConnectionError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);

  const actionable =
    /(Can't reach database server[^\n]*)/i.exec(raw) ??
    /(Authentication failed[^\n]*)/i.exec(raw) ??
    /(password authentication failed[^\n]*)/i.exec(raw) ??
    /(database "[^"]+" does not exist)/i.exec(raw) ??
    /(terminating connection[^\n]*)/i.exec(raw);
  if (actionable) {
    return actionable[1].trim().slice(0, 300);
  }

  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^Invalid `.*` invocation:?$/.test(line));
  return (lines[lines.length - 1] ?? 'unknown connection error').slice(0, 300);
}

export function generateAdminPassword(): string {
  return randomBytes(GENERATED_PASSWORD_BYTES).toString('base64url');
}

/**
 * ADMIN_PASSWORD wins when set; otherwise a cryptographically secure password is
 * generated. Returns undefined when this run does not need a password at all.
 */
export function resolveAdminPassword(
  env: NodeJS.ProcessEnv,
  options: { required: boolean },
): AdminPasswordResolution | undefined {
  const configured = env.ADMIN_PASSWORD;

  if (configured) {
    if (configured.length < PASSWORD_MIN || configured.length > PASSWORD_MAX) {
      throw new ResetAborted(
        `ADMIN_PASSWORD must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters (login schema). Nothing was changed.`,
      );
    }
    return { password: configured, generated: false };
  }

  if (!options.required) {
    return undefined;
  }

  return { password: generateAdminPassword(), generated: true };
}

export function resolveAdminEmail(env: NodeJS.ProcessEnv = process.env): string {
  return (env.ADMIN_EMAIL ?? DEFAULT_ADMIN_EMAIL).toLowerCase().trim();
}
