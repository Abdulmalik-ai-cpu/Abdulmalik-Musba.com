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
| Production  | Supabase Postgres + Vercel/container | the owner’s public site               | no dev database URL, no `ADMIN_AREA_ENABLED` without a session    |

Configuration is read by `@portfolio/config`: the nearest `.env.local`/`.env` is loaded, but
variables already present in the host environment win. This makes the host the authority and
prevents a committed file from silently redirecting production. Never put a production
`DATABASE_URL` or service-role key in a repository file.

## Required host configuration

| Variable                       | Production                                       |
| ------------------------------ | ------------------------------------------------ |
| `DATABASE_URL`                 | Supabase pooler/connection string; server-only   |
| `NEXT_PUBLIC_SITE_URL`         | `https://<domain>` — canonical URLs and sitemap  |
| `SITE_NAME`                    | fallback before the identity row exists          |
| `ADMIN_AREA_ENABLED`           | `true` only where the portal should be reachable |
| `AUTH_ENCRYPTION_KEY`          | 32-byte base64/hex; required for MFA enrolment   |
| `ADMIN_IDENTIFIER_SALT`        | stable salt for admin email/IP hashes            |
| `STORAGE_*` or Supabase values | media bucket and credentials                     |
| `RESEND_API_KEY`, `CONTACT_*`  | only when the owner enables email/webhooks       |
| `NEXT_PUBLIC_TURNSTILE_*`      | only when Turnstile is enabled                   |

Generate `AUTH_ENCRYPTION_KEY` with `openssl rand -base64 32`; store it in the host secret store
and in the owner’s password manager. Losing it does not lose content, but it invalidates existing
TOTP seeds and forces re-enrolment.

## Database migrations

Apply migrations **before** the new application version starts, from a host that can reach the
database:

```bash
npm run db:status
npm run ops:backup -- --out backups/pre-deploy-$(date +%Y-%m-%dT%H-%M)
npm run ops:backup:verify -- --dump … --manifest …
npm run db:migrate
```

The migration runner executes each file in a transaction and records a checksum. Never edit an
applied migration; add a new one. A failed deployment rolls back the application version first,
then uses the pre-deploy backup if the schema change must be reversed. Forward-only migrations
are the default; destructive SQL requires the owner’s explicit approval.

## Media and storage

Local development uses `STORAGE_LOCAL_ROOT` and `STORAGE_BUCKET`. Production should use the
Supabase Storage bucket (D2) or another object store. Media metadata and paths are in PostgreSQL;
bytes are in the bucket. A database restore without the matching media restore produces broken
images, not invented ones. Back up the bucket separately and rehearse a media restore (§45).

## Domain, TLS and redirects

- The primary personal domain is the canonical origin. Add `www` only as a redirect to the
  primary domain; do not serve duplicate content on both.
- TLS is terminated by the host. HSTS is emitted by the application middleware; confirm the host
  does not weaken it.
- Slug changes are recorded in the `redirect` ledger. Permanent moves answer `301`, temporary moves
  `302`; the old URL keeps working (§50, §51).
- `/search` is `NOINDEX`; `/admin` and `/api` are refused by robots; the sitemap lists published
  public routes only.

## Deployment options and the Vercel blocker

The confirmed stack is Vercel (D2). The application builds successfully with Next 15 and runs
with `npm run start` on port 12000. It has **89 route entries** in the production build.

The previous Vercel deployment failed with `exceeded_serverless_functions_per_deployment`. The
team is on the Hobby plan, which limits a deployment to twelve serverless functions; Next’s App
Router emits a function per route (public pages, admin pages and API handlers). The former
project was deleted intentionally by the owner, so there is no current production deployment to
describe as healthy. This is an infrastructure-plan decision, not a code failure. The current
audit status is recorded in
[the production readiness audit](../audits/production-readiness.md): deployment is the one
unverified §132 item. It must be resolved by one of:

1. **Upgrade the Vercel team to a plan whose function limit covers this route count** (the
   conventional fix; no code change), then connect the repository, set the environment variables,
   apply migrations and deploy the green commit.
2. **Run the container target** in this repository on a host that runs one Node process:
   ```bash
   docker build -t portfolio .
   docker run --env-file .env.production -p 12000:12000 portfolio
   ```
   Point the host health check at `/api/health` and run `ops:jobs` from its scheduler. The
   `Dockerfile` is deliberately a single process; it is not a Vercel artifact. It has been built
   and its container answered `/api/health` with `200` against the local database.
3. Do **not** solve this by deleting routes or turning the portal into a fake static page. A
   twelve-function rewrite would be a different application.

Until one option is executed and `/api/health` answers `200` at the public hostname, production
deployment is **not** claimed. The local production server has been verified:
`GET /api/health` → `200`, 13 migrations, database/application/storage/jobs/errors `ok`.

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

One small PostgreSQL database, one application process or a serverless deployment, one object
bucket and a daily logical backup are enough. Caching reduces database work. Do not add a queue
service, a search cluster, a metrics cluster or a second CMS for a single-owner portfolio. The
container option is intentionally a single process; scale only when measured traffic requires it.

Related: [backup and recovery](./backup-and-restore.md),
[monitoring and health](./monitoring-and-health.md), [content portability](./content-portability.md),
`docs/security/incident-response.md`.
