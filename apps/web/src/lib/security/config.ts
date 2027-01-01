import { getServerEnv } from '@portfolio/config';
import { getDefaultPool } from '@portfolio/database';
import {
  decodeEncryptionKey,
  supabaseAuthFromEnv,
  type AuthServiceOptions,
} from '@portfolio/security';

/**
 * Translates server configuration into the authentication service options (§105). Missing
 * secrets are passed through as absent so the service fails closed instead of guessing.
 */
export function authServiceOptions(): AuthServiceOptions {
  const env = getServerEnv();
  let encryptionKey: Buffer | null = null;

  if (env.AUTH_ENCRYPTION_KEY) {
    encryptionKey = decodeEncryptionKey(env.AUTH_ENCRYPTION_KEY);
  }

  return {
    db: getDefaultPool(),
    encryptionKey,
    identifierSalt: env.ADMIN_IDENTIFIER_SALT ?? env.SITE_NAME,
    issuer: env.SITE_NAME,
    policy: {
      absoluteMinutes: env.ADMIN_SESSION_ABSOLUTE_MINUTES,
      idleMinutes: env.ADMIN_SESSION_IDLE_MINUTES,
    },
    supabaseAuth: supabaseAuthFromEnv(env),
  };
}

export function isAdminAreaEnabled(): boolean {
  return getServerEnv().ADMIN_AREA_ENABLED;
}

export function siteUrl(): string | null {
  return getServerEnv().NEXT_PUBLIC_SITE_URL ?? null;
}
