# Abdulmalik Musba — Portfolio Platform

Typed monorepo: a public portfolio site, a super-admin portal, and a REST API,
with a shared Prisma database.

## Stack

| Layer | Technology |
| --- | --- |
| Public site | Next.js 15 (`apps/web`, port 3000) |
| Admin portal | Next.js 15 (`apps/admin`, port 3002) |
| API | NestJS 11 (`apps/api`, port 3001, prefix `/api`) |
| Database | PostgreSQL |
| ORM | Prisma (`prisma/schema.prisma`) |
| Auth | Opaque bearer tokens (`AuthSession`) + bcrypt password hashes |
| Package manager | pnpm workspaces + Turborepo |

## Fresh setup

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment
cp .env.example .env
#   Set DATABASE_URL, and optionally ADMIN_EMAIL / ADMIN_PASSWORD.
#   ADMIN_PASSWORD (8-200 chars) is hashed with bcrypt and never stored in
#   plaintext. When unset, a secure password is generated and printed once.

# 3. Start PostgreSQL (any local instance works), e.g. with Docker:
#    docker run -d --name portfolio-pg -p 5432:5432 \
#      -e POSTGRES_USER=portfolio -e POSTGRES_PASSWORD=portfolio_dev_password \
#      -e POSTGRES_DB=portfolio_dev postgres:16

# 4. Apply migrations (re-runnable)
pnpm db:deploy

# 5. Seed configuration + super admin (idempotent — safe to run repeatedly)
#    Windows (Anaconda Prompt): set "ADMIN_PASSWORD=your-strong-password"
export ADMIN_PASSWORD='your-strong-password'
pnpm db:seed

# 6. Start everything (web :3000, api :3001, admin :3002)
pnpm dev
```

Then open:

- Public site — http://localhost:3000
- Admin portal — http://localhost:3002/login

Log in with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` you configured.

## Useful scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Run web, API, and admin in watch mode |
| `pnpm build` | Production build of all workspaces |
| `pnpm typecheck` | Type-check every workspace |
| `pnpm lint` | Lint every workspace |
| `pnpm db:migrate` | Create/apply a migration in development |
| `pnpm db:deploy` | Apply committed migrations (safe to re-run) |
| `pnpm db:seed` | Seed system configuration + super admin (idempotent) |
| `pnpm db:seed:reset` | Wipe all data, then re-seed (guarded; see `docs/operations/PRODUCTION-RESET.md`) |
| `pnpm db:seed:dry-run` | Show what a reset would delete, without writing |
| `pnpm db:password` | Set the Super Admin password directly (`NEW_ADMIN_PASSWORD`, `--revoke-sessions`) |
| `pnpm test:db-reset` | Seed/reset guard tests (set `TEST_DATABASE_URL` for the database ones) |
| `pnpm db:setup` | Migrate + seed in one step |
| `pnpm db:schema:build` | Regenerate `supabase-schema.sql` after editing a migration |
| `pnpm db:studio` | Open Prisma Studio |

Migrations and the seed are re-runnable: applying `prisma/migrations/*/migration.sql`
or running `pnpm db:seed` twice is a no-op instead of an error. To rebuild a
database from scratch, drop and recreate the database, then run `pnpm db:deploy`
and `pnpm db:seed`; the destructive `prisma migrate reset` wrapper is deliberately
not part of the scripts anymore.

To empty a live database and restore only the bootstrap records, use
`pnpm db:seed -- --reset`. Non-local targets require `--confirm=<database host>`
and the whole operation runs in one transaction. The runbook — Supabase
connection requirements, confirmation flow, verification queries and rollback
limits — is `docs/operations/PRODUCTION-RESET.md`.

## Admin authentication

- Credentials are configured through `ADMIN_EMAIL` / `ADMIN_PASSWORD` and
  stored as a bcrypt hash in the `AdminUser` table. Plaintext passwords are
  never stored.
- Login issues an opaque token persisted in `AuthSession`; the admin client
  sends it as a bearer token and validates the session on refresh.
- Logging out revokes the session server-side.

## Environment variables

See `.env.example` for the root variables and `apps/api/.env.example` for the
API. Never commit `.env` files — `.gitignore` excludes them.
