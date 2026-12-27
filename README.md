# Personal Portfolio — Foundation (Group A)

A long-life personal portfolio platform built as a modular monolith. This repository currently
implements **Sub-Master A: foundation architecture and data model**. Authentication, the Super
Admin Portal, the public design system, search/SEO, integrations and deployment belong to later
groups and are intentionally absent.

The repository is content-empty by design: no sample biography, project, publication or
achievement is committed, and the website shows an explicit empty state until the owner enters
real data.

## Stack

| Concern     | Choice                                                  |
| ----------- | ------------------------------------------------------- |
| Runtime     | Node.js 22+ (verified on Node 24)                       |
| Language    | TypeScript 5.9, strict, `noUncheckedIndexedAccess`      |
| Framework   | Next.js 15 App Router (React 19)                        |
| Database    | PostgreSQL 17 (Supabase Postgres in production)         |
| Validation  | Zod 4 (shared by API, forms and scripts)                |
| Tests       | Vitest 4 (unit + integration against a real PostgreSQL) |
| Lint/format | ESLint 9 flat config, Prettier                          |

## Repository layout

```
apps/web                    Next.js application (public site shell, health API, admin guard)
packages/domain             Framework-free types and value domains (§7, §103)
packages/config             Server configuration, section registry, navigation (§9, §51)
packages/utilities          Period formatting, text and storage helpers
packages/validation         Zod schemas mirroring the database rules (§103)
packages/database           pg pool, migration runner, repositories (§60, §118)
database/migrations         Ordered SQL migrations, the schema source of truth
scripts                     Migration, reset and status CLIs
tests                       Vitest global setup shared by all packages
docs                        Architecture, decisions and development notes
```

Dependency direction: `domain ← config/utilities/validation ← database ← apps/web`. Packages
never import from `apps`; the domain never imports a framework or a driver.

## Getting started

```bash
npm install                       # install workspace dependencies
cp .env.example .env.local        # set DATABASE_URL and TEST_DATABASE_URL
createdb portfolio_dev            # local PostgreSQL
createdb portfolio_test
npm run db:migrate                # apply every migration
npm run dev                       # http://localhost:12000
```

`npm run verify` runs lint, typecheck, the full test suite and a production build.

## Commands

| Command              | Purpose                                                        |
| -------------------- | -------------------------------------------------------------- |
| `npm run dev`        | Next.js development server on port 12000                       |
| `npm run build`      | Production build of the web application                        |
| `npm run start`      | Serve the production build                                     |
| `npm run lint`       | ESLint across the repository                                   |
| `npm run typecheck`  | `tsc --noEmit` in every workspace                              |
| `npm test`           | Vitest unit and integration suites                             |
| `npm run db:migrate` | Apply pending migrations (transactional, checksummed)          |
| `npm run db:status`  | List applied and pending migrations                            |
| `npm run db:reset`   | Drop and rebuild a `dev`/`test` database (`-- --yes` required) |

## Environment variables

| Variable                        | Required | Notes                                            |
| ------------------------------- | -------- | ------------------------------------------------ |
| `DATABASE_URL`                  | yes      | Server-side only. Never exposed to the browser.  |
| `TEST_DATABASE_URL`             | tests    | Database name must contain `test`.               |
| `NEXT_PUBLIC_SITE_URL`          | optional | Canonical origin used for metadata.              |
| `SITE_NAME`                     | optional | Fallback site name; real identity comes from DB. |
| `NEXT_PUBLIC_SUPABASE_URL`      | optional | Storage base URL for public media.               |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | optional | Reserved for Group B.                            |
| `SUPABASE_SERVICE_ROLE_KEY`     | optional | Server-only; never prefix with `NEXT_PUBLIC_`.   |
| `ADMIN_AREA_ENABLED`            | no       | Must stay `false` until Group B authentication.  |

One `.env.local` at the repository root is read by the app, the CLI scripts and the tests.
Variables already present in the environment always win, so hosts and CI keep control.

## What the foundation guarantees

- **One canonical identity.** `person` is a singleton table; every surface reads identity
  through `getCanonicalIdentity()` instead of hardcoding owner details.
- **Time-aware content.** Education, experience, research, projects, publications, skills,
  achievements, articles and timeline entries all carry start/end dates, currency, status,
  display order, visibility, feature flag and an evidence URL, enforced by database checks and
  mirrored by Zod.
- **Publishing safety.** Draft and scheduled articles cannot reach public listings; public
  queries filter on `visibility = 'PUBLIC'`, `deleted_at is null` and, for articles, a publish
  moment in the past.
- **Relationship graph.** Projects connect to studies, experience, research areas, related
  research, publications, skills, media and documents through explicit join tables with foreign
  keys and uniqueness rules.
- **Honest failure.** `/api/health` reports real database and schema state and returns 503 when
  the database is missing or not migrated. The UI never fabricates content.

## Database

Migrations live in `database/migrations` and are applied in filename order inside individual
transactions. Applied migrations are checksummed in `schema_migrations`; editing history is
refused, so changes must roll forward through a new migration. The schema contract, value
domains and relationship edges are asserted by integration tests.

## Security posture at this stage

- No authentication is installed yet, so `/admin` returns 404 unless `ADMIN_AREA_ENABLED=true`,
  and even then it only exposes a read-only foundation diagnostic.
- Secrets stay server-side; only `NEXT_PUBLIC_*` values may reach the browser.
- Response headers set `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  a strict referrer policy and `noindex` for the admin area.
- File upload handling, audit logging and the Super Admin authentication model arrive in
  Groups B and C.

## Documentation

- `docs/architecture/overview.md` — layers, data model and request flow
- `docs/decisions/0001-foundation-choices.md` — decisions taken in Group A
- `docs/development/workflow.md` — how to add an entity, a migration or a query
