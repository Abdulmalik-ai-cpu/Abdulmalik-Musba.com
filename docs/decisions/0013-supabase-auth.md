# 0013 — Supabase Auth for administrator passwords

Status: accepted.

## Decision

New Super Admin accounts are created in Supabase Auth by the owner-run CLI. The application keeps
its existing `admin_user` profile, `SUPER_ADMIN` role, TOTP second factor, server-side sessions,
throttle ledger, recovery tokens and audit trail. `admin_user.auth_user_id` links the profile to
the Supabase Auth UUID; `password_hash` is nullable and is only used by legacy rows created before
this decision.

The CLI does not connect to PostgreSQL. It calls the Supabase Auth Admin API with the server-only
secret key, validates the returned UUID, prints the generated password once, and prints an
idempotent SQL statement for the operator to run in the Supabase SQL Editor. The SQL links the
UUID to `SUPER_ADMIN`; until it succeeds, role provisioning is incomplete.

Supabase Auth owns password hashing, password verification and password updates for linked
accounts. The CLI creates the owner-run bootstrap with `email_confirm: true`; there is no public
signup path. The application still owns TOTP, sessions, throttling and audit because those are
application policy and must not be delegated to a client-controlled JWT claim.

## Why

The previous bootstrap required a working PostgreSQL connection before any account existed. That
made initial production setup fragile and coupled account creation to the same network path as
content. Creating the Auth user first separates identity creation from database provisioning.

The role remains in a server-controlled table. It is never accepted from client metadata or a
JWT, so an ordinary Supabase Auth user cannot grant themselves `SUPER_ADMIN`. The provisioning
SQL is the only write that assigns the role.

## Costs

- Two systems now participate in administrator onboarding: Supabase Auth and PostgreSQL.
- An Auth user can exist without a profile if the operator does not run the SQL. This is
  deliberate; the CLI preserves the UUID and refuses to delete the Auth user automatically.
- Legacy local accounts remain on scrypt until an operator links them. This is transition-only
  compatibility, not a second long-term identity system.
- Supabase Auth availability is now part of administrator login availability. Linked accounts
  fail closed with a 503 when the Auth provider is not configured or unavailable; they never fall
  back to a local hash.
