import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { SecurityError, SecurityNotConfiguredError, ValidationFailureError } from '../errors';
import { assertPasswordPolicy } from '../password';
import { normalizeEmail } from '../tokens';

/**
 * Supabase Auth is the password authority for new administrators. This module is server-only:
 * it must never be imported by a client component, and the secret key must never be prefixed
 * with NEXT_PUBLIC_.
 */
export interface SupabaseAuthUser {
  id: string;
  email: string;
}

export interface SupabaseAuthProvider {
  createUser(input: { email: string; password: string }): Promise<SupabaseAuthUser>;
  signInWithPassword(input: { email: string; password: string }): Promise<SupabaseAuthUser | null>;
  updatePassword(userId: string, password: string): Promise<void>;
}

export interface SupabaseAuthConfig {
  url: string;
  secretKey: string;
}

export interface SupabaseAdminCreation {
  authUserId: string;
  email: string;
  sql: string;
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface ProviderError {
  code?: string;
  status?: number;
  message?: string;
}

function providerError(error: unknown): ProviderError {
  if (typeof error !== 'object' || error === null) return {};
  const candidate = error as Record<string, unknown>;
  return {
    code: typeof candidate.code === 'string' ? candidate.code.toLowerCase() : undefined,
    status: typeof candidate.status === 'number' ? candidate.status : undefined,
    message: typeof candidate.message === 'string' ? candidate.message : undefined,
  };
}

function isDuplicateEmail(error: ProviderError): boolean {
  return (
    error.code === 'email_exists' ||
    /already registered|already exists|user with this email/i.test(error.message ?? '')
  );
}

function providerFailure(action: string, error: ProviderError): SecurityError {
  if (error.status === 429) {
    return new SecurityError(
      'Supabase Auth is temporarily rate limiting requests',
      'auth_provider_rate_limited',
      429,
    );
  }
  if (error.status === 401 || error.status === 403) {
    return new SecurityError(
      'Supabase Auth rejected the server credential',
      'auth_provider_rejected',
      503,
    );
  }
  return new SecurityError(`Supabase Auth could not ${action}`, 'auth_provider_unavailable', 503);
}

/** Validates the UUID returned by Supabase before it can enter application state. */
export function assertSupabaseUserId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new SecurityError(
      'Supabase Auth returned an invalid user id',
      'auth_user_id_invalid',
      502,
    );
  }
  return value;
}

export function assertValidAdminEmail(value: string): string {
  const email = normalizeEmail(value);
  if (email.length > 320 || !EMAIL_PATTERN.test(email)) {
    throw new ValidationFailureError(['Enter a valid email address.'], 'invalid_email');
  }
  return email;
}

/** Generates a password with 256 bits of randomness for the owner-run bootstrap command. */
export function generateAdminPassword(): string {
  return randomBytes(32).toString('base64url');
}

function assertSupabaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SecurityNotConfiguredError('SUPABASE_URL');
  }
  if (url.protocol !== 'https:') {
    throw new SecurityNotConfiguredError('SUPABASE_URL (must be HTTPS)');
  }
  return value.trim().replace(/\/$/, '');
}

/** Returns null when Supabase Auth is not configured, allowing legacy accounts to keep working. */
export function supabaseAuthFromEnv(env: {
  SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
}): SupabaseAuthProvider | null {
  const url = (env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const secretKey = env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secretKey) return null;
  return createSupabaseAuthProvider({ url, secretKey });
}

/** Creates the server-side Supabase client; the secret key never leaves this process. */
export function createSupabaseAuthProvider(config: SupabaseAuthConfig): SupabaseAuthProvider {
  if (!config.secretKey.trim()) throw new SecurityNotConfiguredError('SUPABASE_SECRET_KEY');
  const url = assertSupabaseUrl(config.url);
  const client = createClient(url, config.secretKey.trim(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return {
    async createUser(input) {
      try {
        const { data, error } = await client.auth.admin.createUser({
          email: input.email,
          password: input.password,
          // The owner-run bootstrap is the only creation path; there is no public signup.
          email_confirm: true,
        });
        if (error) {
          const failure = providerError(error);
          if (isDuplicateEmail(failure)) {
            throw new SecurityError(
              'An account with that email already exists',
              'email_exists',
              409,
            );
          }
          if (failure.code === 'invalid_email') {
            throw new ValidationFailureError(['Enter a valid email address.'], 'invalid_email');
          }
          if (failure.code === 'weak_password') {
            throw new ValidationFailureError(
              ['The password does not meet the Supabase Auth policy.'],
              'weak_password',
            );
          }
          throw providerFailure('create the account', failure);
        }
        if (!data.user?.id) {
          throw new SecurityError(
            'Supabase Auth returned no user',
            'auth_provider_invalid_response',
            502,
          );
        }
        return { id: data.user.id, email: normalizeEmail(data.user.email ?? input.email) };
      } catch (error) {
        if (error instanceof SecurityError) throw error;
        throw providerFailure('create the account', providerError(error));
      }
    },

    async signInWithPassword(input) {
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: input.email,
          password: input.password,
        });
        if (error) {
          const failure = providerError(error);
          if (
            failure.code === 'invalid_credentials' ||
            /invalid login credentials/i.test(failure.message ?? '') ||
            failure.status === 400
          ) {
            return null;
          }
          if (failure.code === 'email_not_confirmed') {
            throw new SecurityError(
              'The Supabase Auth email is not confirmed',
              'email_not_confirmed',
              403,
            );
          }
          throw providerFailure('verify the credentials', failure);
        }
        if (!data.user?.id) return null;
        return { id: data.user.id, email: normalizeEmail(data.user.email ?? input.email) };
      } catch (error) {
        if (error instanceof SecurityError) throw error;
        throw providerFailure('verify the credentials', providerError(error));
      }
    },

    async updatePassword(userId, password) {
      try {
        const { error } = await client.auth.admin.updateUserById(userId, { password });
        if (error) {
          const failure = providerError(error);
          if (failure.code === 'user_not_found') {
            throw new SecurityError(
              'The Supabase Auth user no longer exists',
              'auth_user_not_found',
              502,
            );
          }
          if (failure.code === 'weak_password') {
            throw new ValidationFailureError(
              ['The password does not meet the Supabase Auth policy.'],
              'weak_password',
            );
          }
          throw providerFailure('update the password', failure);
        }
      } catch (error) {
        if (error instanceof SecurityError) throw error;
        throw providerFailure('update the password', providerError(error));
      }
    },
  };
}

/**
 * Creates the Auth user without touching PostgreSQL. The caller must still execute the returned
 * SQL in the Supabase SQL Editor; creation is not complete until that provisioning succeeds.
 */
export async function createSupabaseAdminUser(
  provider: SupabaseAuthProvider,
  input: { email: string; password: string },
): Promise<SupabaseAdminCreation> {
  const email = assertValidAdminEmail(input.email);
  assertPasswordPolicy(input.password, { email });

  const created = await provider.createUser({ email, password: input.password });
  const authUserId = assertSupabaseUserId(created.id);
  const createdEmail = assertValidAdminEmail(created.email);
  if (createdEmail !== email) {
    throw new SecurityError(
      'Supabase Auth returned a different email address',
      'auth_email_mismatch',
      502,
    );
  }

  return {
    authUserId,
    email,
    sql: buildAdminProvisioningSql({ authUserId, email }),
  };
}

const sqlLiteral = (value: string): string => `'${value.replace(/'/g, "''")}'`;

/**
 * Emits an idempotent, operator-run provisioning statement. It deliberately contains no
 * password, service key or other credential.
 */
export function buildAdminProvisioningSql(input: { authUserId: string; email: string }): string {
  const authUserId = assertSupabaseUserId(input.authUserId);
  const email = assertValidAdminEmail(input.email);
  const userId = sqlLiteral(authUserId);
  const emailLiteral = sqlLiteral(email);

  return `-- Prerequisite: apply database/migrations/0014_supabase_auth.sql first.
-- This statement only links the Supabase Auth UUID to the application role. It contains no password.
begin;

do $$
declare
  v_auth_user_id uuid := ${userId}::uuid;
  v_email text := ${emailLiteral};
  v_by_auth uuid;
  v_by_email uuid;
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'auth') then
    if not exists (select 1 from auth.users where id = v_auth_user_id) then
      raise exception 'Supabase Auth user % does not exist', v_auth_user_id;
    end if;
  end if;

  select id into v_by_auth
    from public.admin_user
   where auth_user_id = v_auth_user_id;

  select id into v_by_email
    from public.admin_user
   where email = lower(v_email);

  if v_by_auth is not null and v_by_email is not null and v_by_auth <> v_by_email then
    raise exception
      'Auth user % and email % belong to different administrator rows',
      v_auth_user_id, v_email;
  end if;

  if v_by_auth is not null then
    update public.admin_user
       set email = lower(v_email),
           role = 'SUPER_ADMIN',
           status = 'ACTIVE',
           password_hash = null
     where id = v_by_auth;
  elsif v_by_email is not null then
    update public.admin_user
       set auth_user_id = v_auth_user_id,
           role = 'SUPER_ADMIN',
           status = 'ACTIVE',
           password_hash = null
     where id = v_by_email;
  else
    insert into public.admin_user (email, auth_user_id, role, status)
    values (lower(v_email), v_auth_user_id, 'SUPER_ADMIN', 'ACTIVE');
  end if;

  insert into public.audit_log
    (actor_user_id, actor_email, action, entity_type, entity_id, metadata)
  select p.id, p.email, 'ADMIN_USER_CREATED', 'admin_user', p.id::text,
         jsonb_build_object('role', 'SUPER_ADMIN', 'channel', 'supabase_auth')
    from public.admin_user p
   where p.auth_user_id = v_auth_user_id
     and not exists (
       select 1
         from public.audit_log a
        where a.action = 'ADMIN_USER_CREATED'
          and a.entity_id = p.id::text
     );
end
$$;

select id, email, auth_user_id, role, status
  from public.admin_user
 where auth_user_id = ${userId}::uuid;

commit;
`;
}
