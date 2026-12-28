-- 0008_security: administrative identity, sessions, login throttling, account recovery,
-- audit trail and private personal data.
-- Master Prompt references: §34 (admin authentication), §35 (authorization), §36 (security),
-- §38 (audit logging), §52 (public/private boundary), §112 (privacy), §114 (account recovery),
-- §120 (observability privacy).

-- One role exists while a single Super Admin owns the platform (§6, §35). Further roles are
-- added by migration together with their permission mapping, not speculatively.
create type admin_role as enum ('SUPER_ADMIN');

create type admin_status as enum ('ACTIVE', 'DISABLED');

-- Outcomes are recorded so throttling is derived from real attempts (§34, §120: no password,
-- no token, only hashed identifiers).
create type login_outcome as enum (
  'SUCCESS',
  'BAD_PASSWORD',
  'UNKNOWN_EMAIL',
  'MFA_REQUIRED',
  'MFA_FAILED',
  'MFA_REPLAYED',
  'LOCKED',
  'RATE_LIMITED'
);

create table admin_user (
  id uuid primary key default gen_random_uuid(),
  email text not null check (
    email = lower(email)
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  -- scrypt output with its parameters: scrypt$N$r$p$salt$derivedKey (§36).
  password_hash text not null check (length(password_hash) > 0),
  role admin_role not null default 'SUPER_ADMIN',
  status admin_status not null default 'ACTIVE',
  -- The TOTP secret is encrypted with AES-256-GCM before it reaches the database (§36).
  mfa_secret_encrypted text,
  mfa_enrolled_at timestamptz,
  -- Secret generated during enrolment, promoted to mfa_secret_encrypted once a code verifies.
  mfa_pending_secret_encrypted text,
  -- Highest TOTP counter already accepted, so a code cannot be replayed (§34).
  last_totp_counter bigint,
  failed_login_count integer not null default 0 check (failed_login_count >= 0),
  locked_until timestamptz,
  last_login_at timestamptz,
  password_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_user_mfa_consistent
    check ((mfa_secret_encrypted is null) = (mfa_enrolled_at is null))
);

create unique index admin_user_email_key on admin_user (email);

create trigger admin_user_set_updated_at
  before update on admin_user
  for each row execute function set_updated_at();

-- Sessions are server-side and opaque: the cookie carries a random token, the row stores only
-- its SHA-256 hash (§34 secure session management). Absolute and idle expiry are both checked.
create table admin_session (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references admin_user (id) on delete cascade,
  token_hash text not null check (length(token_hash) = 64),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_reason text,
  ip_hash text,
  user_agent text check (user_agent is null or length(user_agent) <= 400),
  constraint admin_session_window check (idle_expires_at <= expires_at)
);

create unique index admin_session_token_key on admin_session (token_hash);
create index admin_session_user_idx on admin_session (user_id, created_at desc);

-- A password that verified correctly but still needs the second factor. The row is single use
-- and expires in minutes, so a stolen password alone never yields a session (§34).
create table admin_login_challenge (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references admin_user (id) on delete cascade,
  token_hash text not null check (length(token_hash) = 64),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create unique index admin_login_challenge_token_key on admin_login_challenge (token_hash);

-- Attempt ledger used for rate limiting and suspicious-login monitoring (§34).
create table admin_login_attempt (
  id bigserial primary key,
  email_hash text not null,
  ip_hash text,
  outcome login_outcome not null,
  created_at timestamptz not null default now()
);

create index admin_login_attempt_email_idx on admin_login_attempt (email_hash, created_at desc);
create index admin_login_attempt_ip_idx on admin_login_attempt (ip_hash, created_at desc);

-- Recovery tokens are minted out of band by the owner-run CLI, never by an anonymous visitor,
-- and are single use (§114).
create table admin_recovery_token (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references admin_user (id) on delete cascade,
  token_hash text not null check (length(token_hash) = 64),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create unique index admin_recovery_token_token_key on admin_recovery_token (token_hash);

-- Administrative actions are auditable: actor, action, entity, before/after state, timestamp
-- (§38). Secrets never enter this table; the writer redacts metadata first (§120).
create table audit_log (
  id bigserial primary key,
  actor_user_id uuid references admin_user (id) on delete set null,
  actor_email text,
  action text not null check (action ~ '^[A-Z][A-Z0-9_]{2,63}$'),
  entity_type text,
  entity_id text,
  metadata jsonb,
  previous_state jsonb,
  resulting_state jsonb,
  ip_hash text,
  user_agent text check (user_agent is null or length(user_agent) <= 400),
  created_at timestamptz not null default now()
);

create index audit_log_created_idx on audit_log (created_at desc);
create index audit_log_action_idx on audit_log (action, created_at desc);
create index audit_log_actor_idx on audit_log (actor_user_id, created_at desc);

-- Private personal data is deliberately separate from the public professional identity (§112).
-- Nothing in the public layer reads this table; it exists so the distinction is structural and
-- cannot be lost by adding a column to `person`.
create table private_personal_data (
  id uuid primary key default gen_random_uuid(),
  legal_name text check (legal_name is null or length(btrim(legal_name)) > 0),
  date_of_birth date,
  phone text,
  postal_address text,
  emergency_contact text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index private_personal_data_singleton_idx on private_personal_data ((true));

create trigger private_personal_data_set_updated_at
  before update on private_personal_data
  for each row execute function set_updated_at();

comment on type admin_role is 'Authorization role (§35). Only SUPER_ADMIN exists until another role is designed with its permissions.';
comment on type admin_status is 'Lifecycle of an administrative account (§34): DISABLED accounts cannot authenticate.';
comment on type login_outcome is 'Recorded authentication outcome (§34). Never stores credentials, only hashed identifiers (§120).';
comment on table admin_user is 'Administrative account (§34). One Super Admin owns the platform (§6); the password is stored only as a scrypt hash.';
comment on column admin_user.mfa_secret_encrypted is 'TOTP secret encrypted with AES-256-GCM (§36). Never logged or returned by an API.';
comment on column admin_user.last_totp_counter is 'Highest accepted TOTP counter; prevents replay of an intercepted code (§34).';
comment on table admin_session is 'Server-side session (§34). Only the SHA-256 hash of the cookie token is stored.';
comment on table admin_login_challenge is 'Single-use second-factor challenge issued after a correct password (§34).';
comment on table admin_login_attempt is 'Login attempt ledger backing rate limiting and suspicious-login monitoring (§34).';
comment on table admin_recovery_token is 'Single-use, time-boxed recovery token minted by the owner-run CLI (§114).';
comment on table audit_log is 'Append-only administrative audit trail (§38): actor, action, entity, state before and after.';
comment on table private_personal_data is 'Private personal data, structurally separate from the public identity (§112). No public reader exists.';
