# Repository notes for agents

## What this repository is

Personal portfolio platform, built incrementally from prompt documents in the repository root
(`Portfolio Master Prompt v1.3.docx`, `Sub-Master A…H .docx`). Groups A (foundation), B (security
and authentication), C (Super Admin Portal and CMS) and D (public website) are implemented; later
groups add search and SEO, integrations and operations. Do not implement later-group scope unless
asked.

## Commands

```bash
npm run verify        # lint + typecheck + tests + build — run before committing
npm run dev           # Next.js on port 12000
npm run db:migrate    # apply pending migrations
npm run db:status     # applied vs pending
npm run db:reset -- --yes  # destructive, dev/test databases only
npm test              # Vitest; needs PostgreSQL from TEST_DATABASE_URL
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
  `npm run auth:create-admin -- --email <address>` (prints a generated password once).
- Recovery and second-factor reset: `npm run auth:recover -- --email <address>` and
  `npm run auth:reset-mfa -- --email <address>`. There is no HTTP endpoint that mints tokens or
  accounts.
- `AUTH_ENCRYPTION_KEY` (32 bytes, base64 or hex) is required before MFA enrolment; without it
  enrolment answers 503 instead of storing a seed in clear. `ADMIN_IDENTIFIER_SALT` keys the
  hashes of emails and IP addresses.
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

- `public_search_document` is the only source for public search. Every branch applies the
  visibility, soft-delete and publishing gates; never add a search query against the base tables.
  `searchPublicContent` adds the enabled-section filter and literal substring fallback.
- `taxonomy_term` is the shared register for `CATEGORY`, `TAG`, `TOPIC`, `TECHNOLOGY`, `INDUSTRY`
  and `CONTENT_TYPE`; `content_taxonomy` assigns terms by entity table name and id. `research_area`
  and `skill_category` remain dedicated reusable registers. Do not create a second tag table.
- `buildPageMetadata` (`apps/web/src/lib/seo.ts`) is the only metadata builder. Every public page
  calls `pageMetadata`; do not hand-write `openGraph`, canonical or robots tags. Description falls
  back to the site description, then tagline, then a neutral sentence.
- Structured data builders live in `apps/web/src/lib/structured-data.ts` and render through
  `JsonLd`. Omit unknown fields; never emit empty `sameAs` or invented identifiers.
- `sitemap.ts` and `robots.ts` are `force-dynamic`. The sitemap includes only enabled listing
  routes and public detail rows; admin, preview, API and `NOINDEX` records are excluded from both.
- A slug change inserts a `redirect` row in the same transaction (`recordSlugRedirect`). The
  middleware reads `/api/v1/redirects/map` and caches it for 30 seconds; a failed map read serves
  the page. The owner manages rows at `/admin/seo`.
- HOME and ABOUT have their own routes; `loadPageBySlug` refuses any non-`CUSTOM` page so their
  slugs cannot answer a duplicate URL.
- `/articles` and `/awards` are seeded redirect rows; `/articles/:slug` is a `next.config`
  redirect to `/writing/:slug`.

## Deployment (Vercel)

- The public site is the Vercel project rooted at `apps/web` (`abdulmalik-musba-com-web`). The
  retired `…-admin` and `…-api` projects were deleted; the Super Admin Portal lives inside
  `apps/web` as a route group and there is no separate API service.
- Public surfaces never crash on a database outage: `loadIdentity()` returns `ready`,
  `not-configured` or `unavailable`, and `/api/health` is the authoritative 503 signal.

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
- Per-record SEO overrides are `seo_title`, `seo_description` and `robots_policy`. The canonical
  URL always comes from the route path; do not store a second canonical address.
- Redirect targets are site paths or absolute `http(s)` URLs. Protocol-relative targets (`//…`)
  are rejected in validation and ignored by the matcher.
- Never commit owner content or fixtures: the site must show honest empty states until real
  data exists. `database/seeds` stays empty; its README says why.
- `/admin` stays unreachable unless `ADMIN_AREA_ENABLED=true`. Every admin route is guarded:
  pages in the portal layout, API handlers with `authorizeAdminRequest`, state changes with
  `assertRequestOrigin`.
- Design tokens live in `apps/web/src/app/globals.css`; components must not use raw hex values.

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
  `content_taxonomy` is one of them.
- Middleware is async because it reads the redirect map. Middleware tests must `await` it and stub
  `fetch`; the module-level redirect cache has `resetRedirectCache()` for tests.
- The redirect map is cached for 30 seconds, so a newly created redirect can take that long to
  answer in a running server. A direct database change does not clear the cache.
- `next start` serves the build it was launched with. After `npm run build`, restart the server —
  a stale `next-server` keeps old chunks and answers 404 for routes added since it started.
