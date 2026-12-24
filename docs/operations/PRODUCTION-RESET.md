# Production database reset

How to empty the production database and restore its bootstrap records, using
`pnpm db:seed -- --reset`. The reset keeps the schema, indexes, constraints and
the `_prisma_migrations` history; it only removes application rows and re-creates
the system configuration plus the single Super Admin.

Read the warnings in §9 before you run anything.

## 1. Prerequisites

- Node.js 20+ and pnpm 10 (same versions as `packageManager` / CI).
- PostgreSQL client tools (`psql`, `pg_dump`, `pg_restore`) on `PATH`. On Windows,
  `conda install -c conda-forge postgresql` inside Anaconda Prompt is enough.
- A clone of this repository with the branch you intend to deploy already checked
  out, and `pnpm install` completed.
- The production database password, and a maintenance window you are allowed to
  use.
- `ADMIN_PASSWORD` for the new Super Admin, ideally set. Passwords must be 8–200
  characters (the same rule as `loginSchema` / `changePasswordSchema` in
  `packages/validation`). When it is unset the seed generates a cryptographically
  secure password and prints it exactly once, because that is the only way to hand
  it over. An existing password or hash is never printed.

## 2. Environment configuration

Set these in the shell that runs the command. Do not commit them to `.env`.

| Variable             | Required                | Meaning                                                     |
| -------------------- | ----------------------- | ----------------------------------------------------------- |
| `DATABASE_URL`       | yes                     | PostgreSQL connection string for the target database        |
| `ADMIN_PASSWORD`     | recommended             | Password for the re-created Super Admin; generated if unset |
| `ADMIN_EMAIL`        | no                      | Super Admin email, defaults to `admin@abdulmalik-musba.com` |
| `NEW_ADMIN_PASSWORD` | `pnpm db:password` only | Replacement password for the existing account               |

Windows (Anaconda Prompt):

```bat
set "DATABASE_URL=postgresql://postgres:URL_ENCODED_PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres?sslmode=require"
set "ADMIN_EMAIL=admin@example.com"
set "ADMIN_PASSWORD=REPLACE_WITH_A_STRONG_PASSWORD"
```

POSIX:

```bash
export DATABASE_URL='postgresql://postgres:URL_ENCODED_PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres?sslmode=require'
export ADMIN_EMAIL='admin@example.com'
export ADMIN_PASSWORD='REPLACE_WITH_A_STRONG_PASSWORD'
```

The password inside `DATABASE_URL` must be URL-encoded: `@` → `%40`, `#` → `%23`,
`:` → `%3A`, `/` → `%2F`, `?` → `%3F`, `%` → `%25`, space → `%20`.

## 3. Database connection requirements

- Use the **direct connection** on port **5432** (Supabase dashboard → Project
  Settings → Database → Connection string → Direct connection). The **session
  pooler** on port 5432 also works.
- Do **not** use the transaction pooler on port 6543. `TRUNCATE`, DDL and Prisma
  migrate need a session-scoped connection.
- Supabase requires TLS: keep `?sslmode=require` on the URL and set
  `PGSSLMODE=require` for `psql`, `pg_dump` and `pg_restore`.
- The reset only runs against a database whose migrations are already applied. The
  seed aborts when `_prisma_migrations` is missing, when committed migrations are
  not applied yet, when a required table is absent, or when the `public` schema
  contains a table this repository does not declare in `prisma/schema.prisma`. Run
  `pnpm db:deploy` first when it says so.

## 4. Executing the reset

1. Announce the maintenance window and stop the production API so nothing writes
   mid-truncate (Railway → API service → disable the public domain or scale to 0).
2. Take a backup and prove it is readable:

```bat
pg_dump -Fc -f "backup-before-reset.dump"
pg_restore --list "backup-before-reset.dump" > nul && echo BACKUP OK
```

3. Inspect what will be deleted. This changes nothing:

```bat
pnpm db:seed -- --reset --dry-run
```

4. Run the reset:

```bat
pnpm db:seed -- --reset
```

5. Verify (§7), restart the API, then sign in to the admin portal and re-enter the
   real content.

The command is safe to repeat: a second run truncates the freshly seeded rows and
recreates them, so the end state is identical.

## 5. Production safety confirmation

Any database that is not `localhost` / `127.0.0.1` / `::1` is treated as
production, as is any run with `NODE_ENV=production` or `RAILWAY_ENVIRONMENT` set.
On such a target the reset requires explicit confirmation equal to the host of
`DATABASE_URL`:

```bat
pnpm db:seed -- --reset --confirm=db.PROJECT_REF.supabase.co
```

Behaviour:

- Without `--confirm`, an interactive terminal is prompted to type the host.
- Without `--confirm` and without a TTY (CI, scripts), the run aborts and prints
  the exact command to use.
- A mismatched `--confirm` value aborts before any write, which protects against
  pointing the command at the wrong Supabase project.
- Local databases need no confirmation, so `pnpm db:seed -- --reset` still works
  during development.

Safety properties of the implementation:

- A wrong `--confirm` host, and a production-like target with no `--confirm` in a
  non-interactive shell, both abort *before* a connection is opened (`CI`,
  `NODE_ENV=production`, `RAILWAY_ENVIRONMENT`, a non-local host and any Supabase
  endpoint are treated as production-like).
- The target connection is validated next; a bad URL or credential fails with a
  clear message, a masked connection string and no writes.
- Every table is emptied and re-seeded inside a single transaction with
  `SET LOCAL lock_timeout = '15s'`. A failure rolls back to the exact previous
  state; a busy database fails fast instead of hanging.
- `_prisma_migrations`, the schema, indexes, foreign keys and the partial unique
  index that enforces one `SUPER_ADMIN` are never touched.
- Only tables declared in `prisma/schema.prisma` (plus Prisma's implicit `_AToB`
  join tables) are truncated; unknown tables abort the run.

## 6. Expected output

```text
[info] Connected to postgres as postgres on db.PROJECT_REF.supabase.co
[info] PostgreSQL 15.x on x86_64-pc-linux-gnu

[warn] DESTRUCTIVE OPERATION: every row below will be deleted.
[warn] Target: postgres on db.PROJECT_REF.supabase.co

       AdminUser                    1 rows
       Article                     12 rows
       ...
       TOTAL                      438 rows across 32 tables
       (11 table(s) already empty and omitted above)

[ok] Reset complete: 32 tables emptied and re-seeded.
[ok] Super Admin: admin@example.com (password read from ADMIN_PASSWORD, stored as a bcrypt hash).
[ok] Verified: superAdmins=1 settings=1 seo=1 nav=11 migrations=3
Seed complete.
```

When `ADMIN_PASSWORD` is unset, the same run ends with:

```text
[ok] Super Admin: admin@example.com (bcrypt hash stored).
[warn] ADMIN_PASSWORD was not set, so a password was generated for this run.
[warn] Generated password (shown once, never printed again): <24 characters>
[warn] Store it now. Change it later with `pnpm db:password` (NEW_ADMIN_PASSWORD).
```

The generated value exists only in that line of output; nothing stores it in
plaintext. Capture it before the terminal scrolls, or re-set it with
`pnpm db:password`.

## 7. Verification queries

```bat
npx prisma migrate status
npx prisma migrate diff --from-url "%DATABASE_URL%" --to-schema-datamodel prisma/schema.prisma --script
```

Expect `Database schema is up to date!` and `-- This is an empty migration.`

```sql
-- one active super admin, one settings row, one SEO row, eleven nav items
SELECT (SELECT count(*) FROM "AdminUser"    WHERE "role" = 'SUPER_ADMIN') AS super_admins,
       (SELECT count(*) FROM "AdminUser"    WHERE NOT "isActive")        AS disabled_admins,
       (SELECT count(*) FROM "SiteSetting")                              AS settings,
       (SELECT count(*) FROM "SeoConfig")                                AS seo,
       (SELECT count(*) FROM "NavItem")                                  AS nav_items,
       (SELECT count(*) FROM "_prisma_migrations"
        WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL)     AS migrations;

-- content must be empty after a reset
SELECT (SELECT count(*) FROM "Education")           AS education,
       (SELECT count(*) FROM "Article")             AS articles,
       (SELECT count(*) FROM "ContactSubmission")   AS submissions,
       (SELECT count(*) FROM "AuthSession")         AS sessions,
       (SELECT count(*) FROM "AuditLog")            AS audit_rows;

-- the lockout counters must be clear for the super admin
SELECT "email", "isActive", "failedLoginAttempts", "lockedUntil"
FROM "AdminUser" WHERE "role" = 'SUPER_ADMIN';
```

```bat
:: the reset password must authenticate (200 + token)
curl -s -o nul -w "login: %{http_code}\n" -X POST "https://API_HOST/api/auth/login" ^
  -H "Content-Type: application/json" ^
  -d "{\"email\":\"%ADMIN_EMAIL%\",\"password\":\"%ADMIN_PASSWORD%\"}"
```

## 8. Password recovery

`pnpm db:password` updates the existing Super Admin without touching content,
reactivates the account, clears `failedLoginAttempts` and `lockedUntil`, and
optionally ends active sessions.

```bat
set "NEW_ADMIN_PASSWORD=REPLACE_WITH_A_STRONG_PASSWORD"
pnpm db:password
pnpm db:password --revoke-sessions
```

Use it when:

- the password was lost after `pnpm db:seed` (the seed never prints it);
- the account is locked out from repeated failed logins;
- the database must not be reset but the credential has to change.

A full reset also resets the password: `ADMIN_PASSWORD` becomes the new password.

## 9. Warnings and rollback limitations

- The reset is destructive. Every content row is deleted: profile, education,
  experience, research, projects, skills, publications, articles and their
  revisions, media metadata, contact submissions, social links, custom nav items,
  admin sessions and audit logs. Only the seeded defaults come back.
- There is no undo inside the tool. Recovery means restoring a backup:
  `pg_restore --clean --if-exists -d "$DATABASE_URL" backup-before-reset.dump`,
  or the managed Supabase backup / PITR for the project.
- A database restore does not restore objects in Supabase Storage. Uploaded files
  survive a reset while their `Media` rows disappear, so re-upload or delete the
  orphans deliberately.
- Resetting logs every admin out (all `AuthSession` rows are deleted) and clears
  audit history, which may be a compliance problem. Export `AuditLog` first if it
  is retained elsewhere.
- The destructive `prisma migrate reset --force` wrapper (`pnpm db:reset`) has been
  removed from `package.json` on purpose: it drops the schema and is too easy to
  point at the wrong database. Use this document for a schema-preserving reset, and
  drop/recreate the database when you really want a blank one.
- Never paste production credentials into `.env`, shell history or a ticket.
  Prefer a short-lived shell variable and close the terminal afterwards.
- The seed refuses to run when the database is behind the migrations, has no
  migration history, or contains tables this project does not own. Treat those
  aborts as signals to investigate, not as obstacles to work around.

## 10. Tests

The guards and the workflow have their own suite:

```bash
# unit tests (no database needed): arg parsing, target classification,
# confirmation matching, deletion plan, secret masking, password policy
pnpm test:db-reset

# full suite against an isolated database (never DATABASE_URL)
export TEST_DATABASE_URL='postgresql://portfolio:portfolio_dev_password@localhost:5432/portfolio_reset_test'
pnpm test:db-reset
```

The database-backed cases cover: normal seed and its idempotency, generated
password hashing, dry run leaving data untouched, a full reset (content removed,
`_prisma_migrations` preserved, defaults recreated, bcrypt verifies), the
single-Super-Admin constraint, foreign-key cascade through `AuthSession`, rollback
after an injected constraint failure, confirmation mismatch, the CI/non-interactive
guard, and refusal of foreign tables. They skip themselves when
`TEST_DATABASE_URL` is not set, so they can never reach a production database.

Preserved by a reset, in one line: schema, tables, columns, types, indexes,
constraints (including the single-Super-Admin partial unique index), extensions,
sequences (reset to 1), and `_prisma_migrations`.
