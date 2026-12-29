# Group G implementation report

Scope: Sub-Master G — infrastructure, deployment and operations. This report is a work record,
not a claim that every external infrastructure action is finished. The deployment item is
explicitly open.

## Change manifest

### CREATE

| Path                                                      | Why                                                       |
| --------------------------------------------------------- | --------------------------------------------------------- |
| `database/migrations/0013_operations.sql`                 | Private `error_event` ledger (§46, §67)                   |
| `packages/database/src/repositories/operations.ts`        | Error record/read/count and real queue counts             |
| `packages/database/src/repositories/export.ts`            | `CONTENT_EXPORT_TABLES` + `exportContent` (§69, §70)      |
| `packages/database/tests/operations.test.ts`              | Error redaction, window count, export scope               |
| `apps/web/src/lib/observability/error-reporting.ts`       | Safe API error recording                                  |
| `apps/web/src/instrumentation.ts`                         | Next uncaught-request error hook                          |
| `apps/web/src/lib/system-health.ts`                       | Real probes for database/storage/adapters/jobs/errors     |
| `apps/web/src/lib/public-cache.ts`                        | One `public-content` tag + invalidation helper            |
| `apps/web/src/app/api/health/route.ts`                    | Rewritten health contract (200/503)                       |
| `apps/web/src/app/(admin)/admin/(portal)/health/page.tsx` | Owner health view                                         |
| `apps/web/src/app/(admin)/admin/(portal)/export/page.tsx` | Owner export view                                         |
| `apps/web/src/app/api/v1/admin/export/route.ts`           | Session-guarded JSON export                               |
| `apps/web/tests/system-health.test.ts`                    | Real probes and error-degradation test                    |
| `scripts/security-check.ts`                               | Committed-credential scan                                 |
| `scripts/ops-database.ts`                                 | Shared database/CLI safety helpers                        |
| `scripts/ops-backup.ts`                                   | Dump + manifest + local media archive                     |
| `scripts/ops-backup-verify.ts`                            | Disposable restore and count comparison                   |
| `scripts/ops-restore.ts`                                  | Guarded restore                                           |
| `scripts/ops-jobs.ts`                                     | Cron-safe due publication + webhook run                   |
| `scripts/export-content.ts`                               | Portable JSON export CLI                                  |
| `Dockerfile`, `.dockerignore`                             | Portable single-process deployment target                 |
| `infrastructure/README.md`                                | Provider setup and reproducible infrastructure inputs     |
| `docs/operations/*`                                       | Backup, monitoring, jobs/caching, portability, deployment |
| `docs/decisions/0010-infrastructure-and-operations.md`    | Operations decisions and open blocker                     |

### MODIFY

| Path                                                                                                           | Change                                                   |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `packages/database/src/repositories/index.ts`                                                                  | Export operations/export repositories                    |
| `packages/database/tests/helpers.ts`                                                                           | Add `error_event` to truncation list                     |
| `apps/web/src/lib/security/respond.ts`                                                                         | Route unhandled API failures through `reportServerError` |
| `apps/web/src/lib/public-content.ts`, `public-page.ts`, `public-site.ts`, `identity.ts`, `public-discovery.ts` | Use the shared public cache                              |
| CMS, settings, sections, profile, dashboard write routes                                                       | Invalidate `public-content` after commit                 |
| `apps/web/src/app/api/health/route.ts`                                                                         | Real probes and honest 503                               |
| Admin portal layout                                                                                            | Add System health and Content export links               |
| `.github/workflows/verify.yml`                                                                                 | Security gate + backup-restore job                       |
| `package.json`                                                                                                 | Ops/security/export scripts; verify includes security    |
| `README.md`, `AGENTS.md`, `docs/architecture/overview.md`, ADR index, `.env.example`                           | Operations documentation                                 |
| `.gitignore`                                                                                                   | Ignore backup/export artifacts                           |

### DELETE

None. No route, table, content row or owner data was deleted. No migration was edited or
rewritten.

### DO NOT TOUCH

- Applied migrations `0001`–`0012` and their checksums.
- Owner content: no biography, project, publication, achievement or media fixture is committed.
- D1–D6 confirmed decisions and the §24 palette.
- Group H scope: no production audit report, no invented completeness score.
- Private data: no contact message, admin credential, session, analytics row or error body is
  exposed in the export or health response.
- Production secrets and the Vercel account: no plan change, project deletion or production
  database mutation without the owner.

## Acceptance checklist

| Criterion                                                                          | Status                         | Evidence                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pipeline runs lint, type check, tests, build and security checks before deployment | **Met in the repository**      | `verify.yml` runs all six plus `security:audit`; `npm run verify` runs the same local sequence (build + credential scan).                                                                                                                                                                                                                                                                   |
| A backup has been restored successfully at least once                              | **Met**                        | `ops:backup` + `ops:backup:verify` against PostgreSQL 17: 13 migrations, all 48 content counts matched, disposable database dropped. The CI `backup-restore` job repeats it.                                                                                                                                                                                                                |
| Health checks and error tracking report real status                                | **Met**                        | `/api/health` live `200` with database/application/storage/jobs/errors `ok`; `reportServerError` test makes health `degraded`; `/admin/health` uses the same probes.                                                                                                                                                                                                                        |
| Content can be exported                                                            | **Met**                        | `/api/v1/admin/export` returned `portfolio-export/v1`, 48 tables, excludes `contact_message`; CLI wrote 17 rows.                                                                                                                                                                                                                                                                            |
| Unpublishing clears the cache                                                      | **Met**                        | Live: cached project stayed after a direct DB title edit, then disappeared after the CMS unpublish action. `admin-content-api` asserts `revalidateTag('public-content')`.                                                                                                                                                                                                                   |
| Production deployment is deliberate, traceable and healthy                         | **Not met — external blocker** | Vercel Hobby permits twelve serverless functions; the build has 82 route entries and the previous deploy was refused with `exceeded_serverless_functions_per_deployment`. The former project is not discoverable by the available token. The Dockerfile builds and its container answered `/api/health` with `200` locally, but no production host has been changed without owner approval. |

## Verification run

- `npm run db:migrate`: `0013_operations` applied.
- `npm run typecheck`: all workspaces pass.
- `npm run lint`: pass.
- `npm run verify`: lint, all workspace type checks, 415 tests across 40 files, Next 15 production
  build (82 route entries) and the credential scan all pass.
- The one test-only issue found during the run (no Next incremental-cache store when a route is
  called directly) is handled by the guarded direct-read fallback in `public-cache.ts`.
- `npm run security:check`: 362 repository text files scanned, no credential finding.
- `npm run security:audit`: critical gate passes; one high advisory remains in Next 15's nested
  PostCSS and needs an owner decision.
- Live `/api/health`: `200`, all checks `ok`/`not_configured`, 13 migrations, queues/errors zero.
- Live backup verification on PostgreSQL 17: 237,745 bytes, 13 migrations, 48 content counts
  matched (including one project and one person), disposable database dropped.
- Live export: admin JSON and CLI JSON both `portfolio-export/v1`.
- `Dockerfile`: built successfully and the container answered `/api/health` with `200` against
  the local PostgreSQL 16 database on a mapped port.

## Open items

1. Choose the production hosting path: upgrade Vercel to a plan that covers the function count,
   or run the container target. Then deploy the green commit and confirm `/api/health` at the
   public hostname.
2. Decide on the Next 16 upgrade for the high PostCSS advisory, or record acceptance.
3. Schedule `ops:backup`/`ops:backup:verify` and `ops:jobs` on the chosen host; the repository
   provides the commands and the CI proof, not a paid scheduler.
4. Add a retention/pruning job for error, analytics and contact-attempt rows in a later
   operations pass if the owner wants automatic deletion.
