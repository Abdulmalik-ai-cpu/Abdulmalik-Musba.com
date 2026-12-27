# Repository notes for agents

## What this repository is

Personal portfolio platform, built incrementally from prompt documents in the repository root
(`Portfolio Master Prompt v1.3.docx`, `Sub-Master A…H .docx`). Group A (foundation) is
implemented; later groups add authentication, admin portal, design system, search, integrations
and operations. Do not implement later-group scope unless asked.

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

## Deployment (Vercel)

- The public site is the Vercel project rooted at `apps/web`.
- `apps/admin/vercel.json` and `apps/api/vercel.json` disable Git deployments for two retired
  projects that still point at the previous multi-app layout. The Super Admin Portal lives inside
  `apps/web` as a route group and there is no separate API service, so those projects should be
  deleted once a Vercel token is available.
- Public surfaces never crash on a database outage: `loadIdentity()` returns `ready`,
  `not-configured` or `unavailable`, and `/api/health` is the authoritative 503 signal.

## Conventions

- Migrations are append-only SQL in `database/migrations`. Editing an applied file fails the
  checksummed runner; add a new migration instead.
- Time-aware entities must carry the §7 field set and the three check constraints
  (`*_period_valid`, `*_current_open`, `*_status_current_consistent`).
- TypeScript value domains in `packages/domain/src/enums.ts` must match PostgreSQL enums;
  `packages/database/tests/schema.test.ts` compares them.
- Public reads always filter `visibility = 'PUBLIC'`, `deleted_at is null`, and for articles
  `status = 'PUBLISHED' and published_at <= now()`.
- Never commit owner content or fixtures: the site must show honest empty states until real
  data exists.
- `/admin` stays unreachable unless `ADMIN_AREA_ENABLED=true`; authentication is Group B.
- Design tokens live in `apps/web/src/app/globals.css`; components must not use raw hex values.

## Gotchas

- `@portfolio/config` loads the nearest `.env.local`/`.env` into `process.env`. Variables
  already set in the environment win. Next.js does not load the repository-root env file itself.
- The `pg` client keeps `DATE` columns as `YYYY-MM-DD` strings (`types.setTypeParser` in
  `packages/database/src/client.ts`). Do not reintroduce JS `Date` for calendar dates.
- `packages/database/src/migrations.ts` resolves the migrations directory from
  `process.cwd()`/`MIGRATIONS_DIR`; it must stay out of bundled browser code paths.
- Tests truncate shared tables, so test files run sequentially (`fileParallelism: false`).
- Join tables have composite keys and no `id`; the test insert helper returns `''` for them.
