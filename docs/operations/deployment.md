# Deployment, environments and rollback (§61, §62, §63, §115)

This repository is one Next.js application plus one PostgreSQL database. The application is a
modular monolith: public pages, the Super Admin Portal and the admin API ship together. There is
no separate API service and no second content store.

## The pipeline

`.github/workflows/verify.yml` is the gate. It runs on every push and pull request:

1. install from the lockfile (`npm ci`);
2. apply pending migrations to a disposable PostgreSQL 17 service;
3. lint (`npm run lint`);
4. type check (`npm run typecheck`);
5. unit and integration tests (`npm test`) against real PostgreSQL;
6. production build (`npm run build`);
7. credential scan (`npm run security:check`);
8. dependency audit gate (`npm run security:audit`, failing on critical findings);
9. a separate `backup-restore` job that creates a backup and restores it into a disposable
   database (§45).

`npm run verify` runs the same local sequence through build and the credential scan. A deployment
is deliberate when it starts from a commit whose `verify` run is green; a red run must not be
promoted. The build is reproducible from `package-lock.json`, and migrations are checksummed and
ordered, so the same commit applies the same schema.

The dependency audit is currently green at the **critical** gate. `next@15.5.31` still carries a
nested `postcss@8.4.31` with high-severity advisories; `npm audit fix --force` proposes Next 16,
which is a breaking framework upgrade and is not smuggled into Group G. Treat the high finding as
an owner decision: upgrade Next 16 on a branch, run the full verification, or accept the build-time
exposure with the advisory tracked. Do not report the audit as clean while it is not.

## Environments

| Environment | Database                             | Purpose                               | Rules                                                             |
| ----------- | ------------------------------------ | ------------------------------------- | ----------------------------------------------------------------- |
| Development | local `portfolio_dev`                | daily work, destructive reset allowed | `.env.local`; never point at production                           |
| Test        | local `portfolio_test`               | Vitest, truncates tables              | name must contain `test`; `tests/test-database.ts` refuses others |
| Staging     | separate Supabase project or DB      | rehearsal for migration and restore   | same code, separate secrets, no indexing, basic auth              |
| Production  | Supabase Postgres + Vercel container | the owner’s public site               | no dev database URL, no `ADMIN_AREA_ENABLED` without a session    |

Configuration is read by `@portfolio/config`: the nearest `.env.local`/`.env` is loaded, but
variables already present in the host environment win. This makes the host the authority and
prevents a committed file from silently redirecting production. Never put a production
`DATABASE_URL`, `SUPABASE_SECRET_KEY` or another API secret in a repository file.

## Required host configuration

| Variable                               | Production                                       |
| -------------------------------------- | ------------------------------------------------ |
| `DATABASE_URL`                         | Supabase pooler/connection string; server-only   |
| `PORT`                                 | `12000`; the container listens on this port      |
| `NEXT_PUBLIC_SITE_URL`                 | `https://<domain>` — canonical URLs and sitemap  |
| `SITE_NAME`                            | fallback before the identity row exists          |
| `ADMIN_AREA_ENABLED`                   | `true` only where the portal should be reachable |
| `AUTH_ENCRYPTION_KEY`                  | 32-byte base64/hex; required for MFA enrolment   |
| `ADMIN_IDENTIFIER_SALT`                | stable salt for admin email/IP hashes            |
| `STORAGE_*` or Supabase values         | media bucket and credentials                     |
| `NEXT_PUBLIC_SUPABASE_URL`             | public Supabase project URL                      |
| `SUPABASE_URL`                         | server-side Supabase URL; falls back to public   |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public Supabase key; safe to expose              |
| `SUPABASE_SECRET_KEY`                  | server-only Supabase key; never `NEXT_PUBLIC_`   |
| `RESEND_API_KEY`, `CONTACT_*`          | only when the owner enables email/webhooks       |
| `NEXT_PUBLIC_TURNSTILE_*`              | only when Turnstile is enabled                   |

Generate `AUTH_ENCRYPTION_KEY` with `openssl rand -base64 32`; store it in the host secret store
and in the owner’s password manager. Losing it does not lose content, but it invalidates existing
TOTP seeds and forces re-enrolment.

## Database migrations

Apply migrations **before** the new application version starts, from a host that can reach the
database. The Supabase Auth administrator flow requires `0014_supabase_auth.sql`; do not create
the Auth user until that migration is applied:

```bash
npm run db:status
npm run ops:backup -- --out backups/pre-deploy-$(date +%Y-%m-%dT%H-%M)
npm run ops:backup:verify -- --dump … --manifest …
npm run db:migrate
```

The migration runner executes each file in a transaction and records a checksum. Never edit an
applied migration; add a new one.

### A database whose SQL was pasted by hand

Supabase's SQL editor is a fine way to create the schema once, but a database built that way has
no `schema_migrations` ledger: `npm run db:migrate` replays `0001` over the existing types and
fails with `42710 type "visibility" already exists`, and the dashboard reports pending migrations
that are in fact present. Record what already exists instead of replaying it:

```bash
npm run db:status                # names the files whose objects already exist
npm run db:baseline              # dry run: record / pending / blocked, per file
npm run db:baseline -- --confirm # write the ledger rows for everything already present
npm run db:migrate               # apply only what is genuinely missing
```

`db:baseline` reads each migration file for the objects it creates and drops, then compares that
with the live schema. It only ever inserts bookkeeping rows, and it records a file only when every
object it creates is present; objects a later file drops are not required. A file with no
verifiable object (documentation only, such as `0007`) is recorded once a later migration is in
place, because replaying it would fail wherever a later file removed what it comments on.

If no shell can reach the database, generate the same bookkeeping as SQL and paste it into the
Supabase SQL editor:

```bash
npm run db:baseline -- --print-sql > baseline.sql
```

The script creates `schema_migrations` and then inserts one row per migration the schema already
reflects, each guarded by the presence of every object that migration creates. It never creates,
alters or drops a table. Run it, then reload `/admin`: files it could not confirm stay pending
until `npm run db:migrate` applies them.

If a file is only **partly** present the command writes nothing and names what is missing. That
means the SQL was pasted from an older copy of the file or was cut off; apply the missing objects
or drop the affected table and re-run `npm run db:migrate`, then baseline again. Use
`-- --through 0011` to reconcile only the early files.

A schema created from the retired Prisma model is a different case: its table names differ, so
every SQL-first migration is still pending and applies cleanly, leaving the old tables unused.
Drop them once the new site is serving. A failed deployment rolls back the application version first,
then uses the pre-deploy backup if the schema change must be reversed. Forward-only migrations
are the default; destructive SQL requires the owner’s explicit approval.

## Media and storage

Local development uses `STORAGE_LOCAL_ROOT` and `STORAGE_BUCKET`. Production should use the
Supabase Storage bucket (D2) or another object store. Media metadata and paths are in PostgreSQL;
bytes are in the bucket. A database restore without the matching media restore produces broken
images, not invented ones. Back up the bucket separately and rehearse a media restore (§45).

The repository currently ships only the local filesystem driver. A Vercel container filesystem is
ephemeral, so uploads written through that driver cannot be treated as durable. Do not enable
production media uploads until a durable object-store driver is implemented and exercised.

The Supabase key migration is covered in [Supabase API keys](./supabase-api-keys.md). The
first-administrator flow is in [Admin bootstrap](./admin-bootstrap.md).

## Domain, TLS and redirects

- The primary personal domain is the canonical origin. Add `www` only as a redirect to the
  primary domain; do not serve duplicate content on both.
- TLS is terminated by the host. HSTS is emitted by the application middleware; confirm the host
  does not weaken it.
- Slug changes are recorded in the `redirect` ledger. Permanent moves answer `301`, temporary moves
  `302`; the old URL keeps working (§50, §51).
- `/search` is `NOINDEX`; `/admin` and `/api` are refused by robots; the sitemap lists published
  public routes only.

## Vercel service configuration

The confirmed stack is Vercel (D2). The root `vercel.json` defines one service, `app`:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "services": {
    "app": {
      "root": ".",
      "runtime": "container",
      "entrypoint": "Dockerfile"
    }
  },
  "rewrites": [{ "source": "/(.*)", "destination": { "service": "app" } }]
}
```

`app` is a container service rooted at the repository root. It builds the existing `Dockerfile`
and receives every public path through the catch-all. There is no `web` Next.js service and no
service binding: this is one Next.js application, and a second service would rebuild the same code
without a request source.

The container listens on port 12000. Set `PORT=12000` in the Vercel project as well; Vercel's
container runtime routes to port 80 by default, so without the variable the container and router
disagree.

Vercel Hobby limits a deployment to twelve functions. This layout creates one container function
instead of one function per App Router route, so the previous
`exceeded_serverless_functions_per_deployment` failure is avoided. Vercel Services and the
container runtime are beta; the trade-off is a Docker image build and container cold starts
instead of the native Next.js build path.

Production is still **not** claimed. The former Vercel project was deleted intentionally and no
replacement project has been created or observed healthy. The current audit status is in
[the production readiness audit](../audits/production-readiness.md). To complete the deployment:

1. Create the Vercel project from the repository root and set `PORT=12000` plus the whole host
   configuration table.
2. Apply migrations from a trusted shell against the production database.
3. Deploy a commit whose `verify` run is green.
4. Confirm `/api/health` answers `200` at the public hostname and `/admin/login` is guarded.

Do not solve the function limit by deleting routes or turning the portal into a static page. A
twelve-function rewrite would be a different application.

## Rollback

1. Stop traffic or put the site in maintenance mode.
2. Restore the previous application build/commit (Vercel deployment rollback, or redeploy the
   previous image).
3. If the database changed, restore the pre-deploy backup into a new database, verify with
   `ops:backup:verify`/`ops:restore`, then switch `DATABASE_URL`.
4. Restart the server after the build or environment change (`next start` keeps the build it was
   launched with).
5. Check `/api/health` and `/admin/health`; run `ops:jobs`; confirm a public page and sign-in.
6. Record the rollback and open a follow-up with the failing migration or deploy log.

## Cost control (§121)

One small PostgreSQL database, one application container, one object bucket and a daily logical
backup are enough. Caching reduces database work. Do not add a queue service, a search cluster, a
metrics cluster or a second CMS for a single-owner portfolio. The container option is intentionally
a single process; scale only when measured traffic requires it.

Related: [backup and recovery](./backup-and-restore.md),
[monitoring and health](./monitoring-and-health.md), [content portability](./content-portability.md),
`docs/security/incident-response.md`.
