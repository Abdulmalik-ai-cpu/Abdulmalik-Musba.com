# Monitoring and health (§46, §67)

The owner can answer “is the site working?” from two places: `/api/health` for machines and
`/admin/health` for a person. Both read the same probes; neither invents a green tick.

## `/api/health`

`GET /api/health` is public, uncached, and returns `200` only when the database is connected and
every migration in `database/migrations` is recorded in `schema_migrations`. It returns `503`
otherwise, and `migrations.pending` says how many files are still outstanding (`null` when the
running image carries no migration directory, in which case readiness falls back to the ledger). It never includes a connection string,
a secret or a stack trace.

```json
{
  "status": "ok",
  "checks": {
    "database": "ok",
    "application": "ok",
    "storage": "ok",
    "email": "not_configured",
    "integrations": "not_configured",
    "analytics": "not_configured",
    "background_jobs": "ok",
    "errors": "ok"
  },
  "details": [
    {
      "name": "database",
      "status": "ok",
      "durationMs": 12,
      "detail": "Connected; 14 migrations applied."
    }
  ],
  "migrations": { "applied": 14, "pending": 0 },
  "queues": { "dueScheduled": 0, "pendingWebhooks": 0, "failedDeliveries24h": 0 },
  "errors": { "recent": 0 },
  "runtime": { "environment": "production", "uptimeSeconds": 3600, "node": "v22.0.0" },
  "timestamp": "2026-12-29T19:53:44.277Z"
}
```

| Check             | What is verified                                                                               | Honest failure                                       |
| ----------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `database`        | A real query, the `schema_migrations` ledger against the migration files, and connection state | `unavailable`; the route answers `503`               |
| `application`     | The Node process is executing the request                                                      | `unavailable`                                        |
| `storage`         | The configured storage driver can stat/read the bucket                                         | `unavailable`                                        |
| `email`           | Adapter switch plus provider configuration                                                     | `not_configured` when off, `unavailable` when broken |
| `integrations`    | Every enabled adapter is connected; disabled adapters are not failures                         | `degraded` when an enabled adapter is broken         |
| `analytics`       | The first-party adapter switch                                                                 | `not_configured` when off                            |
| `background_jobs` | Due scheduled rows, queued webhooks and failed deliveries in the last 24h                      | `degraded` on failed deliveries                      |
| `errors`          | Rows in `error_event` in the last 24h                                                          | `degraded` when one exists                           |

`not_configured` is not an error: optional providers are off by choice. The master status is
`unavailable` when the database is down, `degraded` when any probe is degraded or unavailable,
otherwise `ok`.

## `/admin/health`

The portal page shows the same checks, durations, migration count, queue counts, recent error
count and runtime. Its System status panel names the outstanding work: `N migrations pending —
run npm run db:migrate` when the ledger lags the repository, or `No migration ledger — run npm
run db:migrate` when the database has never been migrated. It is behind the Super Admin session and `ADMIN_AREA_ENABLED`; it does not
expose a public status page. The page is the owner-facing answer to §67.

## Error tracking

`error_event` is a private table written by `reportServerError()` and Next's
`instrumentation.ts` `onRequestError` hook. It stores the source (`server`, `api`, `page`), route,
method, status code, error name, message, digest and request id. It never stores a request body,
query string, header, cookie, stack trace or credential. The health check turns any row from the
last 24 hours into `degraded`, so an unhandled failure cannot be invisible.

Read the table through the admin health page or a private SQL session. Do not add an endpoint
that returns error rows to the public site.

## Logs and request tracing

- Middleware assigns an `x-request-id` to every request and returns it in the response.
- API requests emit one JSON access-log line: request id, method, path and timestamp. No query
  string, header, body or caller address.
- The Next.js runtime writes build and server errors to the platform log; `error_event` is the
  durable record.
- `/api/health` is `no-store` and is the authoritative liveness/readiness signal for a host health
  check.

## Performance, API, database and integration monitoring

The health checks measure their own work in `durationMs`, including the database query, queue
count and error count. The access log gives per-request tracing, and the error ledger records
unhandled failures. The platform’s own request dashboard (Vercel or container logs) remains the
place for latency and traffic graphing; this repository does not fabricate a metrics service or
store a second copy of visitor traffic. `background_jobs` is the operational queue monitor.

Before launch and weekly thereafter:

1. `curl -fsS https://<host>/api/health` and confirm `200` plus `database: ok`.
2. Open `/admin/health` and confirm every optional service is either `ok` or `not_configured`.
3. Check `errors.recent`; a non-zero value needs triage, not a reset.
4. Run `npm run ops:jobs` and confirm due rows and webhooks are drained.
5. Run or inspect the latest `ops:backup:verify` result.

## Retention and privacy

`error_event` is small and private. Keep at most 90 days; prune it with the same database backup
that precedes the deletion. Contact attempts, analytics and notifications have their own retention
notes in `docs/architecture/security.md`. No monitoring record contains raw IP addresses, request
bodies or secrets.

## Related

- [Backup and recovery](./backup-and-restore.md)
- [Deployment and rollback](./deployment.md)
- `docs/security/incident-response.md`
