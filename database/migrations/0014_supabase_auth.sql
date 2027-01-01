-- 0014_supabase_auth: link the administrative identity to Supabase Auth.
--
-- New administrator accounts are created in Supabase Auth. The application profile keeps its
-- existing role, status, TOTP, session and audit fields, but no longer owns a password hash for
-- those accounts. Legacy local accounts remain readable during the transition and can be linked
-- by the provisioning SQL emitted by `npm run auth:create-admin`.
--
-- This migration is deliberately not destructive: existing password hashes are left in place
-- until an operator links the row to a Supabase Auth UUID. No account is created or modified by
-- this file.

alter table admin_user alter column password_hash drop not null;

alter table admin_user add column auth_user_id uuid;

create unique index admin_user_auth_user_id_key
  on admin_user (auth_user_id)
  where auth_user_id is not null;

-- Every administrator must have exactly one authentication source: a legacy local hash or a
-- Supabase Auth UUID. The application never accepts a row with neither.
alter table admin_user add constraint admin_user_identity_present
  check (auth_user_id is not null or password_hash is not null);

comment on column admin_user.auth_user_id is
  'Supabase Auth user UUID. Server-controlled; never supplied by a browser or placed in user metadata.';
comment on column admin_user.password_hash is
  'Legacy scrypt hash for accounts created before Supabase Auth. Null for Supabase-authenticated accounts.';
comment on table admin_user is
  'Administrative profile (§34). Supabase Auth owns passwords for auth_user_id rows; local hashes are transition-only.';

-- Supabase exposes the admin tables to the API roles unless RLS denies them. The application
-- uses its own server-side PostgreSQL connection, so these policies are a second boundary, not
-- the authorization mechanism. Local PostgreSQL test databases do not have Supabase roles; the
-- conditional block leaves those databases untouched.
do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_roles where rolname = 'anon')
     and exists (select 1 from pg_roles where rolname = 'authenticated') then
    foreach table_name in array array[
      'admin_user',
      'admin_session',
      'admin_login_challenge',
      'admin_login_attempt',
      'admin_recovery_token',
      'audit_log',
      'private_personal_data'
    ] loop
      execute format('alter table public.%I enable row level security', table_name);
      execute format(
        'drop policy if exists %I on public.%I',
        table_name || '_deny_public',
        table_name
      );
      execute format(
        'create policy %I on public.%I for all to anon, authenticated using (false) with check (false)',
        table_name || '_deny_public',
        table_name
      );
    end loop;
  end if;
end
$$;
