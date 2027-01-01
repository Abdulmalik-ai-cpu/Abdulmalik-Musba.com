# Personal Portfolio

A long-life personal portfolio platform built as a modular monolith. This repository currently
implements **Sub-Master A: foundation architecture and data model**, **Sub-Master B: security,
authentication and privacy**, **Sub-Master C: Super Admin Portal and CMS**, **Sub-Master D: public
website, design system and brand**, **Sub-Master E: search, SEO, taxonomy and URLs**,
**Sub-Master F: contact, notifications, analytics, integrations and AI boundaries**,
**Sub-Master G: infrastructure, deployment and operations**, and
**Sub-Master H: testing, documentation and production audit**. The code and test audit is
complete. The root `vercel.json` configures one Vercel container service, but no production
deployment has been observed healthy because the former Vercel project was deleted by the owner.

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
apps/web                    Next.js application: public site shell, health and identity APIs,
                            admin portal and admin APIs
packages/domain             Framework-free types and value domains (§7, §103)
packages/config             Server configuration, section registry, navigation (§9, §51)
packages/utilities          Period formatting, text and storage helpers
packages/validation         Zod schemas mirroring the database rules (§103)
packages/database           pg pool, migration runner, repositories (§60, §118)
packages/security           Supabase Auth adapter, legacy scrypt, TOTP, tokens, AES-GCM,
                            CSRF and origin guards, upload policy, authentication service
packages/integrations       email and webhook adapter contracts and providers (§30–§31, §44, §56)
database/migrations         Ordered SQL migrations, the schema source of truth
database/seeds              Empty by design; see its README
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

`npm run verify` runs lint, typecheck, the full test suite, a production build and the repository
credential scan.

## Commands

| Command                     | Purpose                                                         |
| --------------------------- | --------------------------------------------------------------- |
| `npm run dev`               | Next.js development server on port 12000                        |
| `npm run build`             | Production build of the web application                         |
| `npm run start`             | Serve the production build                                      |
| `npm run lint`              | ESLint across the repository                                    |
| `npm run typecheck`         | `tsc --noEmit` in every workspace                               |
| `npm test`                  | Vitest unit and integration suites                              |
| `npm run db:migrate`        | Apply pending migrations (transactional, checksummed)           |
| `npm run db:baseline`       | Record SQL that was applied by hand (`-- --confirm` to write)   |
| `npm run db:status`         | List applied and pending migrations, and flag unrecorded SQL    |
| `npm run db:reset`          | Drop and rebuild a `dev`/`test` database (`-- --yes` required)  |
| `npm run ops:backup`        | Write a checksummed PostgreSQL dump, media archive and manifest |
| `npm run ops:backup:verify` | Restore a dump into a disposable database and compare counts    |
| `npm run ops:restore`       | Restore a dump into an explicit target (`--yes` required)       |
| `npm run ops:jobs`          | Run due scheduled publication and queued webhooks once          |
| `npm run export:content`    | Write the portable `portfolio-export/v1` JSON                   |
| `npm run security:check`    | Scan repository text files for committed credentials            |
| `npm run security:audit`    | Fail on critical production dependency advisories               |
| `npm run audit:browser`     | Mobile/accessibility smoke audit in headless Chromium           |

## Environment variables

| Variable                               | Required    | Notes                                                       |
| -------------------------------------- | ----------- | ----------------------------------------------------------- |
| `DATABASE_URL`                         | yes         | Server-side only. Never exposed to the browser.             |
| `TEST_DATABASE_URL`                    | tests       | Database name must contain `test`.                          |
| `NEXT_PUBLIC_SITE_URL`                 | optional    | Canonical origin used for metadata.                         |
| `SITE_NAME`                            | optional    | Fallback site name; real identity comes from DB.            |
| `NEXT_PUBLIC_SUPABASE_URL`             | optional    | Public Supabase project URL.                                |
| `SUPABASE_URL`                         | for auth    | Server-only Supabase URL; falls back to the public URL.     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | optional    | Public Supabase key; safe in browser code.                  |
| `SUPABASE_SECRET_KEY`                  | for auth    | Server-only Supabase key; never prefix with `NEXT_PUBLIC_`. |
| `ADMIN_AREA_ENABLED`                   | no          | Opens `/admin`; a signed-in session is still required.      |
| `AUTH_ENCRYPTION_KEY`                  | for MFA     | 32 bytes, base64 or hex (`openssl rand -base64 32`).        |
| `ADMIN_IDENTIFIER_SALT`                | recommended | Keys the hashes of admin emails and addresses.              |
| `ADMIN_SESSION_IDLE_MINUTES`           | no (30)     | Idle session lifetime.                                      |
| `ADMIN_SESSION_ABSOLUTE_MINUTES`       | no (720)    | Absolute session lifetime.                                  |
| `RESEND_API_KEY`                       | no          | Enables the email notification adapter.                     |
| `CONTACT_FROM_EMAIL`                   | no          | Verified sender for contact notification email.             |
| `CONTACT_NOTIFICATION_EMAIL`           | no          | Owner inbox; falls back to the site contact email.          |
| `CONTACT_WEBHOOK_URL`                  | no          | Destination for signed outgoing contact webhooks.           |
| `CONTACT_WEBHOOK_SECRET`               | no          | HMAC key for outgoing webhook signatures.                   |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | no          | Shows the optional Cloudflare Turnstile widget.             |
| `TURNSTILE_SECRET_KEY`                 | no          | Verifies Turnstile tokens server-side.                      |
| `CONTACT_RATE_LIMIT_WINDOW_MINUTES`    | no (10)     | Abuse window for contact attempts.                          |
| `CONTACT_RATE_LIMIT_MAX`               | no (5)      | Attempts allowed in that window.                            |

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

## Super Admin Portal and CMS (Group C)

`/admin` is the only place the site changes (§6, §82). It holds a dashboard that counts real rows,
the content list and edit screens for every managed entity, the media library, the identity and
biography editors, the homepage builder with its per-section switches, navigation, footer,
settings, the audit log, the security panel and the private-data view.

- **One lifecycle.** `publish_state` (`DRAFT`, `IN_REVIEW`, `SCHEDULED`, `PUBLISHED`,
  `UNPUBLISHED`, `ARCHIVED`) with `scheduled_for` and `published_at` sits beside the record
  lifecycle on every publishable table; `article` no longer has a separate status domain.
- **One registry.** `packages/database/src/admin/content-config.ts` declares each entity; the
  generic service in `content-service.ts` implements list, create, update, publish, unpublish,
  schedule, archive, delete, restore, duplicate, reorder and revision history over it.
- **History.** Every write stores a `revision` snapshot with actor, action, summary and publish
  state; a version can be inspected and restored without changing the publish state (§14, §88).
  Biographies are append-only for the same reason.
- **Scheduling.** A due `SCHEDULED` record reads as public at query time on server time, and
  `publishDueContent` promotes it to `PUBLISHED` with an `AUTO_PUBLISHED` revision on the next
  dashboard load (§85). No browser has to stay open.
- **Preview.** `/admin/preview/<entity>/<id>` renders behind the session guard and never touches
  the public routes, so drafts stay private (§84).
- **Honest numbers.** The dashboard counts what is in the database, points at what needs
  attention, and shows an empty state instead of sample content.

## Public website (Group D)

Every public route is server-rendered from published content only (§20, §23): `/`, `/about`,
`/education`, `/experience`, `/research`, `/projects`, `/publications` with publication pages,
`/skills`, `/achievements`, `/writing` with article pages, `/timeline`, `/contact` and the managed
`/pages/<slug>` route.

- **Published content only.** Repositories filter visibility, soft deletion and the publishing
  gate; a section switched off in the CMS drops out of the navigation and its route answers 404.
- **Honest empty states.** Loaders return `ready`, `unavailable` or `not-configured`, so an empty
  database or an outage renders a plain explanation instead of a 500 or invented entries.
- **One design system.** `globals.css` holds the §24 palette and tokens; `public.css` composes the
  components from them. `PageHeader` owns the single h1, and the markdown renderer escapes before
  it emits any tag.
- **Readable dates.** `formatPeriod`, `formatMonthYear` and `formatDate` render "Mar 2024",
  "1 Feb 2025" and "Mar 2024 – Present" in UTC, never a raw database date.
- **Contact is real.** The contact page shows the published email, profiles and links, and its
  form writes a private message to the admin inbox. Delivery is never faked: an unconfigured
  email or webhook adapter is recorded as skipped, while the in-app notification remains durable.

## Search, SEO, taxonomy and URLs (Group E)

`/search` answers real questions over published content (§17), `/search?term=<slug>` browses one
tag (§18), every public page carries metadata and structured data (§26, §90), and a URL that
changes keeps working through a recorded 301 (§50, §51).

- **One search source.** `search_vector` is a generated `tsvector` column on each public content
  table with a GIN index, queried by `packages/database/src/repositories/search.ts`. Every branch
  applies the same gate as the listings, so drafts, private rows and deleted records cannot appear.
- **One vocabulary.** `taxonomy_term` holds categories, tags, topics, technologies, industries and
  content types; each content type joins to it through its own foreign-keyed table.
- **One metadata pipeline.** `lib/seo.ts` resolves portal `seo_record` → page values → site
  settings, and the strictest indexing rule wins. Canonicals are absolute when
  `NEXT_PUBLIC_SITE_URL` is set and relative otherwise; no host is guessed.
- **Crawl policy as pure functions.** `lib/crawl.ts` builds the sitemap and the robots policy, and
  `app/sitemap.ts` / `app/robots.ts` render them per request. `/search` is NOINDEX; the portal and
  the API are refused.
- **Redirect ledger.** `redirect` rows record old paths — a slug rename writes one automatically —
  and middleware (for detail URLs) or the catch-all route handler (for section and unknown paths)
  answers `301` for `PERMANENT` and `302` for `TEMPORARY`.

## Contact, notifications, analytics and integrations (Group F)

The public contact form writes a validated, spam-checked message into the private admin inbox
(§43). The inbox supports every workflow status (`NEW`, `READ`, `IN_PROGRESS`, `RESPONDED`,
`ARCHIVED`, `SPAM`), and every change is audited. A submission always creates a durable in-app
notification; email and webhook delivery are optional adapters whose failure is recorded rather
than reported as success.

- **Spam protection.** A hidden honeypot field, a minimum form-fill time, a hashed-IP rate limit
  and optional Cloudflare Turnstile run before a message is stored. Rejected attempts are counted
  without filling the inbox.
- **Adapter switches.** `/admin/integrations` controls email, first-party analytics and outgoing
  webhooks. The database stores only whether an adapter is enabled and its last status; secrets
  stay in the environment. A missing provider configuration is `MISCONFIGURED`, never `SENT`.
- **Signed, retryable webhooks.** Contact events are queued in `webhook_delivery`; the HTTP
  adapter signs the timestamp and exact body with HMAC-SHA256 and retries with a bounded backoff.
- **Honest analytics.** First-party page views use a daily visitor hash and store no cookie or
  raw IP address. While the analytics adapter is off, `/admin/analytics` says it is not connected
  and the public site sends no events. There are no sample numbers.
- **AI stays out until built.** No AI assistant, MCP server, SDK or public CLI is exposed. The AI
  boundary in §40–§41 and §96–§98 is designed for, not implemented.

## Infrastructure, deployment and operations (Group G)

Operations are deliberately small: one PostgreSQL database, one application process, one object
bucket and a tested backup. The owner can see whether the site is healthy without a third-party
monitoring dependency.

- **Real health.** `/api/health` probes the database, storage, adapters, jobs and recent errors; it
  answers `503` unless the database is reachable and migrated. `/admin/health` shows the same
  checks, durations and queue counts behind the session.
- **Private error ledger.** `error_event` records source, route, method, status, error name,
  message, digest and request id — never a body, query string, header, cookie or stack trace.
  A recent error makes health `degraded`.
- **Verified backup.** `npm run ops:backup` writes a custom PostgreSQL dump, checksum, migration
  list, content counts and media archive. `npm run ops:backup:verify` restores it into a
  disposable database and compares the manifest; the `backup-restore` CI job repeats that on
  PostgreSQL 17. See [backup and recovery](docs/operations/backup-and-restore.md).
- **Cache that cannot leak.** Public loaders use one `public-content` cache tag. Every CMS,
  settings, section and identity write invalidates it after commit; unpublishing removes a cached
  public record. The 60-second TTL is only a safety net.
- **Portable content.** `/admin/export` and `npm run export:content` write the same
  `portfolio-export/v1` JSON: content, relationships, media metadata, history and schema versions,
  without accounts, contact messages, analytics or error rows.
- **Jobs and environments.** `npm run ops:jobs` drains due scheduled publication and queued
  webhooks; development, test, staging and production use separate databases and secrets.
- **Deployment is configured, not verified.** The root `vercel.json` runs one service, `app`,
  as a container from the repository root. One container function avoids Hobby's twelve-function
  serverless limit, so the previous `exceeded_serverless_functions_per_deployment` failure is no
  longer a reason to split the monolith. Set `PORT=12000` in the Vercel project. Production is
  still not claimed until `/api/health` returns `200` at the public hostname. See
  [deployment](docs/operations/deployment.md).

## Testing and production audit (Group H)

The acceptance evidence is executable, not a checklist copied into a document:

- `apps/web/tests/group-h-acceptance.test.ts` drives the §65 journeys and the complete §133 flow
  through the real route handlers, PostgreSQL repositories, local storage and public server
  components: login, dashboard, project creation, image/PDF upload, external link, draft preview,
  publishing, public listing/detail, search, contact submission, inbox review and archive.
- Unit, integration, API and security suites cover validators, time-aware rules, repositories,
  authentication, publishing, media, search/SEO, contact, operations and authorization boundaries.
- [testing.md](docs/development/testing.md) records the test levels, commands and database safety
  rules. [production-readiness.md](docs/audits/production-readiness.md) records every §132 item,
  the evidence and the honest limits.

The audit does **not** claim a production deployment: the former Vercel project was deleted
intentionally and no replacement deployment has been observed healthy. A single-container
`vercel.json` is configured, and the Docker target and production server are verified locally,
but they are not a live production service.

## Database

Migrations live in `database/migrations` and are applied in filename order inside individual
transactions. Applied migrations are checksummed in `schema_migrations`; editing history is
refused, so changes must roll forward through a new migration. The schema contract, value
domains and relationship edges are asserted by integration tests.

## Security posture at this stage

- One administrator, created only by the CLI through Supabase Auth
  (`npm run auth:create-admin -- --email <address>`); there is no HTTP endpoint that mints
  accounts, and no migration seeds one. The CLI prints the SQL that links the Auth UUID to the
  `SUPER_ADMIN` application row.
- Supabase Auth owns new administrator passwords. Legacy local scrypt rows remain valid until the
  owner links them to an Auth UUID. A second factor (TOTP) is required as soon as it is enrolled,
  with the seed encrypted under `AUTH_ENCRYPTION_KEY`.
- Sessions are rows in `admin_session`; the cookie carries an opaque token and the database keeps
  only its SHA-256 hash. Idle 30 minutes, absolute 720 minutes, both configurable.
- Login attempts are throttled (five per email or address in fifteen minutes, ten consecutive
  failures lock the account) and every attempt is kept in the ledger, successes included.
- Every admin page and admin API call passes one guard; state changes also require a same-origin
  request. `/admin` stays closed unless `ADMIN_AREA_ENABLED=true`.
- Admin actions land in `audit_log` with an actor, an IP hash and, where a change has a before and
  an after, the shape of both. The trail never holds content.
- Private records are readable only through the admin API; public reads filter visibility, soft
  deletion, `publish_state` and the scheduled moment in SQL.
- Uploads are validated by signature, declared type, extension, size and filename before anything
  is stored; storage itself waits for the Supabase project (D2).
- Secrets stay server-side; only `NEXT_PUBLIC_*` values may reach the browser. Response headers
  set a per-request CSP with a nonce, HSTS, `X-Frame-Options: DENY`, `nosniff` and a strict
  referrer policy; every API request is logged once with a request id.

The threat boundaries, lifetimes, throttling and recovery paths are in
[`docs/architecture/security.md`](docs/architecture/security.md); what to do when something goes
wrong is in [`docs/security/incident-response.md`](docs/security/incident-response.md).

## Documentation

- `docs/architecture/overview.md` — layers, data model and request flow
- `docs/architecture/security.md` — threat boundaries, sessions, MFA, audit, uploads
- `docs/security/incident-response.md` — the runbook for the six incident types
- `docs/decisions/` — one record per decision: 0001 stack, 0002 authentication, 0003 database,
  0004 content model, 0005 role register, 0006 CMS and publishing, 0007 public rendering,
  0008 search, 0009 contact/integrations, 0010 infrastructure, 0011 testing and audit
- `docs/development/testing.md` — §64 test strategy and evidence
- `docs/audits/production-readiness.md` — §132/§133 audit matrix and limits
- `docs/development/workflow.md` — how to add an entity, a migration or a query
