# Development workflow

## Adding or changing an entity

1. Write a numbered migration in `database/migrations` (`0008_...sql`). Never edit an applied
   migration: the runner refuses checksum changes.
2. Add or update value domains in `packages/domain/src/enums.ts`.
3. Mirror the rules in `packages/validation` using `timeAwareShape` and
   `withTimePeriodRules(schema, { requireStartDate: true })` where a start date is mandatory.
4. Add a repository function in `packages/database/src/repositories`, filtering visibility,
   soft deletion and publication time for public reads.
5. Extend the tests: schema contract, constraints, repository behaviour.

## Writing a migration

```sql
-- 0008_example.sql
create table example (
  id uuid primary key default gen_random_uuid(),
  -- ...
  start_date date,
  end_date date,
  is_current boolean not null default true,
  status record_status not null default 'ONGOING',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint example_period_valid check (end_date is null or start_date is null or end_date >= start_date),
  constraint example_current_open check (not is_current or end_date is null),
  constraint example_status_current_consistent check (is_current = (status = 'ONGOING'))
);
```

Then run `npm run db:migrate` and `npm run db:status`.

## Administrative operations

These commands are the only way to create the account, recover it or clear a lost second factor.
`auth:create-admin` reads `SUPABASE_URL`/`SUPABASE_SECRET_KEY` and does not connect to PostgreSQL;
it prints the SQL that links the Auth UUID to the application role. The recovery commands read
`DATABASE_URL`, `AUTH_ENCRYPTION_KEY` and `ADMIN_IDENTIFIER_SALT`.

```bash
npm run auth:create-admin -- --email owner@example.com   # Supabase Auth + SQL output; no DB connection
npm run auth:recover -- --email owner@example.com        # prints a single-use token (30 minutes)
npm run auth:reset-mfa -- --email owner@example.com      # clears the authenticator, revokes sessions
```

Enrol a second factor at `/admin/security` after the first sign-in. The encryption key must be set
before enrolment, otherwise the page reports that second-factor support is not configured.

## Adding an integration

1. Define the adapter contract and provider in `packages/integrations`, with a test that proves a
   missing configuration is `SKIPPED` and a provider failure is `FAILED`.
2. Add the kind to `integration_kind` and the TypeScript value domain; seed one disabled row in a
   new migration (never edit an applied one).
3. Read secrets from `packages/config`, resolve the switch in `apps/web/src/lib/integrations.ts`,
   and record the delivery outcome.
4. Add the switch and its status to `/admin/integrations`. Do not show a secret, and do not call
   the provider when the row is disabled.

## Testing

See [the test strategy](./testing.md) for the full level map, fixture rules and acceptance
coverage.

- Unit tests cover domain rules, formatting and validation schemas.
- Integration tests run against a real PostgreSQL database (`TEST_DATABASE_URL`), rebuilt from
  migrations by `tests/global-setup.ts` before the suite starts.
- Test files run sequentially because they share one schema; each test truncates the tables it
  uses.
- Fixtures live in `packages/database/tests/helpers.ts` and never leak into application code.

## Conventions

- Server-only modules start with `import 'server-only';` when they touch the database or secrets.
- Dates are ISO strings (`YYYY-MM-DD`); timestamps are ISO instants.
- Public queries return domain objects, never raw rows.
- Components consume design tokens from `apps/web/src/app/globals.css`; no raw hex values.
- Run `npm run verify` before opening a pull request.
