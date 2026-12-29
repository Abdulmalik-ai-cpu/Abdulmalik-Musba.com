# 0010 — Infrastructure, deployment and operations

Status: accepted for the code; one hosting decision remains open.

## Context

Group G has to make the portfolio reproducible after the owner stops developing it (§45, §46,
§54, §61–§63, §67–§70, §83, §102, §115–§117, §121, §122). The confirmed stack is Next.js,
Supabase PostgreSQL/Storage and Vercel (D2). The application is a modular monolith with public
pages, a portal and an admin API in one process, so operations should stay small: one database,
one application process, one bucket and a tested backup.

The acceptance criteria are concrete: a green pipeline, a restored backup, real health and error
reporting, an export, and an unpublish that clears the cache.

## Decisions

### A backup is verified, not assumed

`ops:backup` writes a custom PostgreSQL dump, records its SHA-256, migration list and content
counts, and archives local media when that driver is in use. `ops:backup:verify` creates a
disposable database, restores the dump, checks the required tables, migration count and every
manifest count, then drops the database. The `backup-restore` CI job runs the same proof on
PostgreSQL 17. A provider-managed bucket is recorded as `provider-managed`; the script never
pretends it copied bytes it cannot read.

The retained schedule is documented rather than hidden in code: daily for 30 days, weekly for a
year, and before every migration. Supabase PITR is a backstop when the plan includes it.

### Health reports only measured work

`getSystemHealth()` probes the database with a real query, checks the storage driver, reads
adapter switches, counts due jobs and recent errors, and measures each probe. `/api/health`
answers `503` when the database is missing or unmigrated, and `not_configured` for optional
providers rather than a false green. `/admin/health` shows the same data behind the session.

### Errors are private rows with no request content

`error_event` stores source, route, method, status, error name, message, digest and request id. It
does not store stack traces, bodies, headers, cookies or query strings. `instrumentation.ts`
records uncaught request errors; `reportServerError` records handled API failures. The health
probe degrades while a recent error exists, so an error cannot be invisible.

### One cache tag, invalidated after commit

Public loaders use Next's data cache under `public-content` with a 60-second safety TTL. Every
CMS, settings, section and identity write calls `revalidatePublicContent()` after its transaction
commits. The database query remains the authority on visibility, deletion and publication; the
cache is only a copy of a successful gated query. Scheduled content has at most the TTL of
staleness if no dashboard or `ops:jobs` run promotes it.

### Export is a first-class path

The admin export and `export:content` use the same repository function to write
`portfolio-export/v1`: content, relationships, media metadata, history and migration versions.
Private operational data is excluded. Import is a validated future CLI, not a hidden write path.
The JSON is the portable master copy; the database dump is the exact restore format.

### Vercel Hobby is a hosting blocker, not a code shortcut

The production build has 82 route entries. Next emits serverless functions per route, and the
Hobby plan allows twelve per deployment; the previous deployment failed with
`exceeded_serverless_functions_per_deployment`. The available token also could not find the
former project in the team. Group G does **not** delete routes to fit an arbitrary limit and does
not claim a production deployment that does not exist.

The repository therefore carries a single-process `Dockerfile` as the portable option and the
pipeline as the deployment gate. The owner must either upgrade the Vercel plan to one whose
function limit covers the route count or run the container target. Once either is done, the same
green commit, environment table, migration sequence and health check apply.

### Environments are separated by configuration, not branches

Development, test, staging and production use separate databases and secrets. `@portfolio/config`
lets host environment variables override the nearest env file, so a committed local file cannot
redirect a deployment. The test database guard refuses a name without `test`; the restore command
requires an explicit name and `--yes`, and refuses production-looking names without
`--allow-production`.

### Email remains an adapter

Email delivery still uses the existing Resend adapter and is never reported as sent unless the
provider accepted it. Operations does not add a second mail path; the contact inbox, notification
ledger and `/admin/health` remain the truth.

## Costs and consequences

- One Node process or a Pro Vercel project, one Supabase database, one bucket and daily logical
  backups are adequate. No queue service, search cluster or metrics cluster is introduced.
- The backup and health scripts need `pg_dump`/`pg_restore`; their major version must match the
  server. Container deployments must include the client tools where the scripts run, not
  necessarily in the web image.
- The 60-second cache TTL is a deliberate trade-off between scheduled publication latency and
  database load. A CMS write is immediate.
- The unverified high advisory in Next's nested PostCSS remains an owner decision: upgrade Next 16
  on a dedicated branch and run `npm run verify`, or record acceptance. The critical audit gate is
  green.
- Production deployment remains open until the Vercel plan or container host is executed and
  `/api/health` is green at the public hostname.
