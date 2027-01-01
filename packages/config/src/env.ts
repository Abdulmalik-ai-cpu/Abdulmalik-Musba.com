import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/**
 * Loads the nearest .env.local / .env files into process.env. Variables already present win,
 * so hosts and CI always keep control. The workspace keeps one pair of files at the root.
 */
function loadEnvironmentFiles(): void {
  let directory = process.cwd();

  for (let depth = 0; depth < 4; depth += 1) {
    for (const name of ['.env.local', '.env']) {
      const file = path.join(directory, name);
      if (existsSync(file)) {
        process.loadEnvFile(file);
      }
    }

    const parent = path.dirname(directory);
    if (parent === directory) return;
    directory = parent;
  }
}

loadEnvironmentFiles();

/** Treat an empty environment variable exactly like an unset one. */
const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.url().optional(),
);

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: optionalString,
  SITE_NAME: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(1).default('Personal Portfolio'),
  ),
  NEXT_PUBLIC_SITE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  /** Server-side Supabase URL; falls back to NEXT_PUBLIC_SUPABASE_URL when omitted. */
  SUPABASE_URL: optionalUrl,
  /** Safe to expose: Supabase publishable key (`sb_publishable_...`). */
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  /** Server-only: Supabase secret key (`sb_secret_...`). Never expose to the browser. */
  SUPABASE_SECRET_KEY: optionalString,
  ADMIN_AREA_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /** AES-256-GCM key (base64 or hex, 32 bytes) that protects the TOTP seed (§34, §36). */
  AUTH_ENCRYPTION_KEY: optionalString,
  /** Salt used to hash emails and IP addresses before they reach logs or the database (§120). */
  ADMIN_IDENTIFIER_SALT: optionalString,
  /** Where the media port writes bytes. The Supabase driver replaces this later (D2, §60). */
  STORAGE_LOCAL_ROOT: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(1).default('.storage'),
  ),
  STORAGE_BUCKET: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .regex(/^[a-z0-9-]{3,40}$/)
      .default('portfolio-media'),
  ),
  ADMIN_SESSION_ABSOLUTE_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .default(12 * 60),
  ADMIN_SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  /** Email notification adapter (§43-§44). Absent configuration is a skipped delivery, not a fake send. */
  RESEND_API_KEY: optionalString,
  CONTACT_NOTIFICATION_EMAIL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.email().optional(),
  ),
  CONTACT_FROM_EMAIL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.email().optional(),
  ),
  /** Outgoing webhook adapter (§56). The secret signs the payload; the URL is the destination. */
  CONTACT_WEBHOOK_URL: optionalUrl,
  CONTACT_WEBHOOK_SECRET: optionalString,
  /** Optional CAPTCHA. Without a site key the form uses the local honeypot, time trap and rate limit. */
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalString,
  TURNSTILE_SECRET_KEY: optionalString,
  /** Contact abuse window and threshold (§43 spam protection). */
  CONTACT_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(10),
  CONTACT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class ConfigurationError extends Error {
  override name = 'ConfigurationError';
}

let cachedEnv: ServerEnv | null = null;

/**
 * Parses server configuration once. Secrets stay in the environment (§105); nothing here is
 * imported by client components.
 */
export function getServerEnv(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new ConfigurationError(`Invalid server configuration: ${details}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
