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

## Testing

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
