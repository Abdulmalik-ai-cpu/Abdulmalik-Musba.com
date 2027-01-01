# Repository notes for agents

## What this repository is

Personal portfolio platform, built incrementally from prompt documents in the repository root
(`Portfolio Master Prompt v1.3.docx`, `Sub-Master A…H .docx`). Groups A (foundation), B (security
and authentication), C (Super Admin Portal and CMS), D (public website), E (search, SEO, taxonomy
and URLs), F (contact, notifications, analytics and integrations), G (infrastructure,
deployment and operations) and H (testing, documentation and production audit) are implemented.
The production host is intentionally absent; the H audit records that as the one unverified §132
item. Do not implement later scope unless asked.

## Commands

```bash
npm run verify        # lint + typecheck + tests + build + security scan — run before committing
npm run dev           # Next.js on port 12000
npm run db:migrate    # apply pending migrations
npm run db:status     # applied vs pending
npm run db:reset -- --yes  # destructive, dev/test databases only
npm test              # Vitest; needs PostgreSQL from TEST_DATABASE_URL
npm run ops:backup    # custom dump + manifest; requires pg_dump on PATH
npm run ops:backup:verify # restore into a disposable database and compare counts
npm run ops:jobs      # due scheduled publication + queued webhooks
npm run export:content # portable JSON content export
npm run security:check # credential scan of repository text files
npm run audit:browser  # mobile/accessibility Chromium smoke audit (needs chromium)
```

Local database: `portfolio_dev` and `portfolio_test`, role `portfolio` on 127.0.0.1:5432. There is
no native PostgreSQL in this image and containers do not survive a sandbox rebuild:

```bash
sudo dockerd > /tmp/dockerd.log 2>&1 &
sudo docker run -d --name portfolio-db -e POSTGRES_USER=portfolio \
  -e POSTGRES_PASSWORD=devpassword -e POSTGRES_HOST_AUTH_METHOD=trust \
  -p 5432:5432 postgres:16-alpine
sudo docker exec portfolio-db psql -U portfolio -d postgres \
  -c "create database portfolio_dev;" -c "create database portfolio_test;"
```

## Authentication and the admin portal (Group B)

- One account, role `SUPER_ADMIN`, created only by the CLI:
  `npm run auth:create-admin -- --email <address>` (creates a Supabase Auth user, prints a
  generated password once, and prints the SQL that links the Auth UUID to the `SUPER_ADMIN`
  application row). The create command does not open a PostgreSQL connection.
- Recovery and second-factor reset: `npm run auth:recover -- --email <address>` and
  `npm run auth:reset-mfa -- --email <address>`. There is no HTTP endpoint that mints tokens or
  accounts.
- `AUTH_ENCRYPTION_KEY` (32 bytes, base64 or hex) is required before MFA enrolment; without it
  enrolment answers 503 instead of storing a seed in clear. `ADMIN_IDENTIFIER_SALT` keys the
  hashes of emails and IP addresses. `SUPABASE_URL`/`SUPABASE_SECRET_KEY` are server-only and
  required for Supabase-backed administrator login; legacy local accounts still work until linked.
- Sessions are rows in `admin_session`; the cookie carries an opaque token and the database keeps
  only its SHA-256 hash. Idle 30 minutes, absolute 720 minutes, both configurable.
- `packages/security/src/auth/service.ts` is the only place that writes sessions, the throttle
  ledger, recovery tokens and audit entries.
- Successful sign-ins land in `admin_login_attempt` alongside failures, so `/admin/security` can
  answer "was that me?". API requests emit one access-log line (request id, method, path) and no
  query, header or body content.
- Model and rationale: `docs/architecture/security.md`, ADR `0002`, and the runbook in
  `docs/security/incident-response.md` for anything that goes wrong.

## The CMS (Group C)

- One lifecycle for publishable content: `publish_state` + `scheduled_for` + `published_at`
  (migration `0010`). `article` has no record lifecycle any more; the old `article_status` domain
  is gone. `applyPublishAction` in `packages/database/src/admin/content-service.ts` is the only
  writer of `publish_state`.
- One registry for the CMS: `packages/database/src/admin/content-config.ts` declares table,
  columns, search, sort, slug, parent, soft delete and publishability per entity. Adding an entity
  means a registry entry, a schema in `packages/validation/src/cms.ts` and a descriptor in
  `apps/web/src/lib/admin/registry.ts` — not a new page and service.
- Client components must not import `@portfolio/database` (the barrel pulls in `pg`) and must not
  receive Zod schemas as props: they import `entityUi` from `@/lib/admin/registry` themselves and
  the server passes entity keys and plain data. `next build` fails loudly when this is broken.
- Scheduled publishing has no cron: public queries treat a due `SCHEDULED` row as public, and
  `publishDueContent` promotes it to `PUBLISHED` (with an `AUTO_PUBLISHED` revision) when the
  dashboard loads.
- Every content write appends a `revision` snapshot; restoring a version never changes the
  publish state. Biographies are append-only instead. The audit trail holds actions, not content.
- Page sections delete outright; the other entities soft-delete and are recoverable. Pages have
  no audience column, so a missing `visibility` means public.

## The public website (Group D)

- Routes live in `apps/web/src/app/(public)`. One loader per page type: `public-page.ts`
  (listings and hero data), `public-content.ts` (detail pages), `public-site.ts` (navigation,
  settings, sections), `identity.ts` (canonical person). Server components call repositories
  directly — there is no public JSON API besides `/api/health`.
- Loaders return `ready | unavailable | not-configured`; pages render an empty state or the
  unavailable panel instead of throwing, and no placeholder rows exist (§130).
- Markdown comes from `apps/web/src/lib/markdown.ts`. It escapes first, then emits a small subset;
  biographies are markdown too, so render them through `Prose`, never as a bare string.
- `PageHeader` owns the page h1 and intro; `public.css` composes the §24 palette from the tokens
  in `globals.css`. No raw hex values in components.
- Dates are formatted with `formatPeriod`, `formatMonthYear` and `formatDate` from
  `@portfolio/utilities` (UTC-pinned). Never print a raw `YYYY-MM-DD` to a reader.
- Copy that repeats across pages lives in `apps/web/src/lib/public-copy.ts`; page intros come from
  `publicCopy.sectionIntro`.
- Section visibility comes from `section_setting` through `loadNavigation`; disabling a section
  removes it from the menus and its route answers 404.

## Search, SEO, taxonomy and URLs (Group E)

- Search lives in `packages/database/src/repositories/search.ts` and queries generated
  `search_vector` columns. Keep the visibility gate identical to the listing queries: a record the
  pages refuse to show must not appear in results (§17).
- Public reads go through `apps/web/src/lib/public-discovery.ts`, which wraps every query in a
  fallback so an outage hides results instead of breaking the page.
- `taxonomy_term` is the shared vocabulary (`kind` separates categories, tags, topics,
  technologies, industries and content types); each content type has its own join table. Admin
  entity forms expose terms as the multi-reference field `taxonomyTermIds`.
- Metadata for every public page comes from `apps/web/src/lib/seo.ts` (`pageMetadata`); it always
  yields a title and description, falling back to the site name and a neutral description so a
  page never ships bare. JSON-LD builders live in `lib/structured-data.ts` and are pure — render
  them with `StructuredData`, never as pasted strings.
- Detail routes exist for projects, research, publications, articles and custom pages. A
  publication card links to `/publications/<slug>`; its DOI, external URL and document stay as
  separate links on that page. Search hits use the same detail URLs.
- Sitemap and robots policy are pure functions in `apps/web/src/lib/crawl.ts`; `app/sitemap.ts`
  and `app/robots.ts` only feed them. A NOINDEX `seo_record`, a canonical override or a disabled
  section removes a URL from the sitemap, and `/search`, the portal and previews are never indexed
  (metadata plus `X-Robots-Tag`).
- URLs are part of the contract: use `publicPathForEntity` and `normalisePath` from
  `@portfolio/domain/urls` instead of writing paths by hand. A slug rename records a row in the
  `redirect` ledger. `middleware.ts` (Node runtime) answers a moved detail URL before the dynamic
  page claims it; `app/(public)/[...path]/route.ts` answers section and unknown paths. Both return
  301 for `PERMANENT` and 302 for `TEMPORARY`. A slug that returns to an earlier name deactivates
  the redirect away from the now-current path so the ledger cannot loop. Do not move this to a
  page — `redirect()` and `permanentRedirect()` emit 307/308, not the 301 the requirement names.

## Contact, notifications, analytics and integrations (Group F)

- `POST /api/v1/contact` is the only public write route. It validates with
  `contactSubmissionSchema`, checks origin, applies honeypot, fill-time, hashed-IP rate limiting
  and optional Turnstile, then stores the message and an in-app notification in one transaction.
  Email and webhook delivery happen after that commit; a provider failure must never lose the
  message or be reported as `SENT`.
- `contact_message` is private. Read it only through the Super Admin API/pages. Status changes use
  the transitions in `packages/database/src/repositories/contact.ts` and are audited. Never store
  a raw IP address; `contact_attempt` and `contact_message` keep hashes only.
- Notifications are durable rows. `notification_delivery` records per-channel `SENT`, `SKIPPED` or
  `FAILED`; an unconfigured adapter must show that state, not a fabricated success.
- Email and HTTP webhook providers live in `packages/integrations` behind adapter contracts.
  `apps/web/src/lib/integrations.ts` reads their secrets from the environment and exposes the
  integration switch state. The database stores no API keys. Webhooks are queued in
  `webhook_delivery`, HMAC-SHA256 signed (`timestamp.body`) and bounded-retry; the admin endpoint
  processes due rows.
- Analytics is first-party: `/api/v1/analytics/event` stores a pathname, optional referrer host and
  a daily visitor hash, never a cookie or raw IP. The public beacon mounts only while the analytics
  adapter is enabled. `/admin/analytics` must say "not connected" and show no numbers when it is
  off.
- The environment keys are in `.env.example`: `RESEND_API_KEY`, `CONTACT_FROM_EMAIL`,
  `CONTACT_NOTIFICATION_EMAIL`, `CONTACT_WEBHOOK_URL`, `CONTACT_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and the two contact rate-limit values.
- AI, MCP, SDK and public CLI surfaces are not built. Do not add them behind a hidden UI, and do
  not turn on content generation that could invent facts (§40–§41, §96–§98).

## Testing and the production audit (Group H)

- The acceptance flow is `apps/web/tests/group-h-acceptance.test.ts`: it drives login, dashboard,
  project/article creation, media/document upload, draft preview, publish, public pages, search,
  contact submission and admin review through the real handlers, database, storage and renderers.
- `docs/development/testing.md` explains the levels and fixture rules.
  `docs/audits/production-readiness.md` maps every §132 item to evidence and records the open
  production-deployment item. Do not turn that matrix into a completion claim.
- Tests use a real PostgreSQL database and never commit owner content or fixtures. Files run
  sequentially; `tests/test-database.ts` refuses a database name without `test`.

## Deployment (Vercel)

- The root `vercel.json` defines one service, `app`: a container built from the root `Dockerfile`
  with a catch-all rewrite to `/`. There is no `web` Next.js service and no binding; the Super
  Admin Portal lives inside `apps/web` as a route group and there is no separate API service.
- Set `PORT=12000` in the Vercel project. The container listens on 12000 while Vercel routes to
  port 80 by default.
- Production deployment is still not claimed. The former Vercel project was deleted intentionally;
  the config exists, but no live deployment has been observed healthy.
- Public surfaces never crash on a database outage: `loadIdentity()` returns `ready`,
  `not-configured` or `unavailable`, and `/api/health` is the authoritative 503 signal.
- Supabase uses the current key names `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and
  `SUPABASE_SECRET_KEY`; the retired `anon`/`service_role` names are not read. The secret key is
  server-only. See `docs/operations/supabase-api-keys.md` and `docs/operations/admin-bootstrap.md`.

## Conventions

- Migrations are append-only SQL in `database/migrations`. Editing an applied file fails the
  checksummed runner; add a new migration instead.
- Time-aware entities must carry the §7 field set and the record-lifecycle checks
  (`*_period_valid`, `*_current_open`, `*_status_current_consistent`). Articles are the one
  exception: their `status` is the publishing lifecycle, so `article` carries the first two only.
- TypeScript value domains in `packages/domain/src/enums.ts` must match PostgreSQL enums;
  `packages/database/tests/schema.test.ts` compares them.
- A stint (`experience`) either writes its own `role_title` or links a `role` row; the database
  enforces exactly one, so the display title never has two sources (`coalesce(role.title,
experience.role_title)`).
- Public reads always filter `visibility = 'PUBLIC'`, `deleted_at is null` and the publishing
  gate: `publish_state = 'PUBLISHED'` or a `SCHEDULED` row whose `scheduled_for` has passed.
- Never commit owner content or fixtures: the site must show honest empty states until real
  data exists. `database/seeds` stays empty; its README says why.
- `/admin` stays unreachable unless `ADMIN_AREA_ENABLED=true`. Every admin route is guarded:
  pages in the portal layout, API handlers with `authorizeAdminRequest`, state changes with
  `assertRequestOrigin`.
- Design tokens live in `apps/web/src/app/globals.css`; components must not use raw hex values.

## Operations (Group G)

- `0013_operations.sql` adds `error_event`. It is private operational data, not content; no
  public endpoint reads it. `/api/health` and `/admin/health` both use `getSystemHealth()`.
- A backup is not called reliable until `ops:backup:verify` has restored it into a disposable
  database. The backup manifest records content counts and migration versions, never secret
  values. `pg_dump`/`pg_restore` must match the server major.
- Public reads use Next's data cache with the `public-content` tag (`lib/public-cache.ts`). Every
  admin write calls `revalidatePublicContent()` after commit; do not add a public read outside the
  cached loaders without invalidating this tag.
- `ops:jobs` is the cron-safe job entry point. Do not move scheduled publication or webhook
  retries into a public page request.
- Content export is `portfolio-export/v1` from `exportContent`; admin API and CLI share it.
  Private accounts, contact messages, analytics and error rows are excluded by design.
- Vercel Hobby allows twelve serverless functions and this app builds 89 routes. The root
  `vercel.json` uses one container function instead, so the route count no longer blocks the
  deployment. Do not claim a production deployment until `/api/health` returns 200 at the public
  hostname.

## Gotchas

- Integration tests truncate tables. `tests/test-database.ts` refuses a database whose name does
  not contain `test`, so `portfolio_test` is the only safe target and `portfolio_dev` keeps its
  data.
- The sandbox GitHub token is a read-only installation token: `git push` needs the owner's
  `PORT_DEV` personal access token. Without it, commits stay local.

- `@portfolio/config` loads the nearest `.env.local`/`.env` into `process.env`. Variables
  already set in the environment win. Next.js does not load the repository-root env file itself.
- The `pg` client keeps `DATE` columns as `YYYY-MM-DD` strings (`types.setTypeParser` in
  `packages/database/src/client.ts`). Do not reintroduce JS `Date` for calendar dates.
- `packages/database/src/migrations.ts` resolves the migrations directory from
  `process.cwd()`/`MIGRATIONS_DIR`; it must stay out of bundled browser code paths.
- Tests truncate shared tables, so test files run sequentially (`fileParallelism: false`).
- Join tables have composite keys and no `id`; the test insert helper returns `''` for them.
- `npm run verify` includes the credential scan; `npm run security:audit` is a critical-only
  gate and currently reports a high advisory nested inside Next 15's PostCSS.
- Public cache invalidation is only effective inside a Next request/route context. A script that
  writes directly to PostgreSQL (or a test fixture) bypasses it by design.
- `next start` serves the build it was launched with. After `npm run build`, restart the server —
  a stale `next-server` keeps old chunks and answers 404 for routes added since it started.
