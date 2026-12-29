# Backup and recovery (§45)

A backup is a copy that has been restored and checked. The scripts in this repository create a
real PostgreSQL dump, record its checksum and row counts, and `ops:backup:verify` restores it into
a disposable database and compares the result with the manifest. A dump that has never passed
that check is not called reliable here.

## What is in scope

| Asset                                                                  | How it is captured                                                                           | Where it lives                      |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------- |
| Database (content, history, accounts, audit, inbox, analytics, errors) | `pg_dump --format=custom`                                                                    | `backups/<timestamp>/database.dump` |
| Schema and migration versions                                          | included in the dump; also listed in `manifest.json`                                         | same backup directory               |
| Media and documents                                                    | local bucket archived with `tar`; provider-managed storage is recorded as `provider-managed` | `media.tar.gz` or provider export   |
| Configuration                                                          | variable **names** from `.env.example`; values stay in the secret store                      | `manifest.json`                     |
| Content portability                                                    | `npm run export:content` writes the JSON export (§69, §70)                                   | `exports/` or `--out`               |

Backups deliberately do **not** write secret values, session cookies, request bodies or raw IP
addresses. A restore needs the environment file from the secret store, not from a backup file.

## Commands

```bash
npm run ops:backup -- --out backups/2026-12-29
npm run ops:backup:verify -- \
  --dump backups/2026-12-29/database.dump \
  --manifest backups/2026-12-29/manifest.json
```

`ops:backup` needs `pg_dump` on `PATH`; `ops:restore` and the verifier need `pg_restore`. Use a
client whose major version matches the server. Production is PostgreSQL 17; PostgreSQL 16 locally
with a 17 client fails on `SET transaction_timeout`, which is a client/server mismatch rather than
a corrupt backup.

`ops:backup:verify` creates a database named `portfolio_restore_<epoch>`, restores into it,
checks the required tables, the migration count and every content count in the manifest, then
drops the disposable database. It never touches the source database.

## Frequency and retention

For a single-owner portfolio the economical schedule is:

- **Daily** custom dump plus local media archive, retained for **30 days**.
- **Weekly** copy retained for **12 months**, stored in a different location from the runtime.
- **Before every migration or upgrade**, an on-demand backup and a successful verification.
- If Supabase point-in-time recovery is available on the plan, use it as the database backstop;
  it does not replace a tested logical dump.

The repository does not invent a scheduler. Run `ops:backup` from the host scheduler or a CI
schedule. The `backup-restore` GitHub Actions job proves the commands on PostgreSQL 17 on every
push to `main`.

## Recovery process

1. **Stop writes.** Put the site in maintenance mode or remove the application from rotation.
2. **Prepare an empty database.** Do not restore over the live database while it is accepting
   writes. For a staging rehearsal, use a name containing `restore` or `test`.
3. **Restore the dump.**
   ```bash
   npm run ops:restore -- \
     --dump backups/2026-12-29/database.dump \
     --database portfolio_restore --yes
   ```
   `--allow-production` is required for a production-looking database name. Use it only during a
   declared recovery, never as a convenience.
4. **Restore media.** Extract `media.tar.gz` into the configured `STORAGE_LOCAL_ROOT`, or restore
   the provider's bucket using its native tooling. Media paths in the database are relative to the
   bucket, so keep the bucket name from the manifest.
5. **Restore configuration** from the secret store. The manifest records names only.
6. **Verify before switching traffic.**
   ```bash
   DATABASE_URL=postgres://…/portfolio_restore npm run db:status
   DATABASE_URL=postgres://…/portfolio_restore npm run ops:jobs
   curl -i https://staging.example.com/api/health
   ```
   Check `/admin/health`, a known public detail page and the admin sign-in. Compare the content
   counts in `manifest.json` with the restored database.
7. **Switch the connection string** and restart the server. `next start` keeps the build it was
   launched with; restart after changing configuration.
8. **Record the recovery** in the incident log and run a fresh backup immediately after the
   restored system is healthy.

## Evidence and limits

- The verified run in this repository used PostgreSQL 17, 13 migrations and all 48 content-table
  counts matched; the dump was 237,745 bytes. The CI job repeats the restore check.
- A logical dump has an RPO equal to the backup interval (24 hours on the schedule above). A
  backup taken immediately before a migration is the recovery point for that migration.
- Provider-managed object storage is not copied by these scripts. Its own backup/export is the
  source of truth for media, and a media restore must be rehearsed separately.
- A restore into a different PostgreSQL major version requires the matching client and a test
  restore first.
- The backup directory contains application data. Keep it private, encrypt it at rest, and never
  commit it (`backups/` and `exports/` are ignored).

Related: [monitoring and health](./monitoring-and-health.md), [deployment](./deployment.md),
`docs/security/incident-response.md`.
