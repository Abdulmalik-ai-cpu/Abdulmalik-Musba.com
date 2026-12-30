# Infrastructure as code and provider setup (§61)

The application is small enough that a full Terraform stack would cost more than it protects.
The reproducible unit is the repository plus the documented provider settings below; the
container path is in `Dockerfile`, and the database schema is in `database/migrations`.

## Reproducible inputs

| Concern             | Reproducible artifact                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| Application build   | `package-lock.json`, `Dockerfile`, `npm run build`                                                     |
| Database schema     | `database/migrations/*.sql`, checksummed runner, `npm run db:migrate`                                  |
| Runtime environment | `.env.example` plus the table in `docs/operations/deployment.md`; values live in the host secret store |
| Deployment gate     | `.github/workflows/verify.yml` (lint, types, tests, build, credential scan, audit, backup restore)     |
| Storage layout      | `STORAGE_BUCKET` + relative media keys in `media_asset`                                                |
| Health              | `/api/health`; host health check should call it                                                        |
| Backup              | `ops:backup`, `ops:backup:verify`, `ops:restore`; daily schedule on the host                           |
| Jobs                | `ops:jobs` every five minutes on the host                                                              |

## Provider setup order

1. **PostgreSQL.** Create a Supabase project (production) and a separate staging project. Store the
   pooler connection string as `DATABASE_URL`; do not use the secret key in the web process.
2. **Storage.** Create one private bucket and set `STORAGE_BUCKET`; set the storage driver
   credentials in the host secret store. Keep the bucket private; public media is served by the
   application route. The current repository has only a local filesystem driver, so media uploads
   are not durable on Vercel until the object-store driver is implemented.
3. **Application host.** Create the Vercel project from the repository root; the root
   `vercel.json` runs one `app` container service from the `Dockerfile`. Set `PORT=12000` and
   every variable in the deployment table. Keep `ADMIN_AREA_ENABLED` false until the Super Admin
   is created.
4. **Database migration.** Run `npm run db:migrate` from a one-off job or trusted shell before the
   new application version receives traffic.
5. **Domain and TLS.** Point the primary domain at the host, add `www` only as a redirect, and let
   the host manage the certificate. The application emits HSTS and the CSP.
6. **Monitoring.** Point the host health check at `/api/health`; schedule `ops:jobs`; schedule
   `ops:backup` and `ops:backup:verify`; keep the alert destination in the owner’s records.
7. **First admin.** `npm run auth:create-admin -- --email <address>` and store the one-time
   password and MFA recovery codes in the password manager.

## Secrets

The Supabase secret key (server only), `AUTH_ENCRYPTION_KEY`, `ADMIN_IDENTIFIER_SALT`,
email/webhook/Turnstile keys and the database URL are secret values. The Supabase URL and
publishable key are public identifiers. Secret values belong in the host secret store and the
owner’s password manager. The repository contains names and empty placeholders only. A backup
manifest records names, never values.

## Why not a second infrastructure tool

A single-owner portfolio has one database, one bucket, one application process and one domain.
Adding Terraform state, a cloud account and a second deployment path would add credentials and
failure modes without improving the reproducible build, migration or restore. If the owner later
runs multiple environments, the provider resources can be captured in Terraform without changing
the application contract.
