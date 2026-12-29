# Background jobs and public caching (§54, §68, §83)

## Jobs

Scheduled publication and webhook delivery are the two background jobs in the MVP. Neither runs
inside the request that changes content:

- `publishDueContent` promotes a `SCHEDULED` row whose `scheduled_for` has passed to
  `PUBLISHED` and appends an `AUTO_PUBLISHED` revision.
- `listDueWebhookDeliveries` plus the signed HTTP adapter retries queued contact webhooks with a
  bounded backoff.

`npm run ops:jobs` is the cron-safe entry point. It runs both jobs once and exits:

```bash
npm run ops:jobs
```

Run it from the host scheduler every 5 minutes, or call it from the dashboard's existing
`/api/v1/admin/dashboard` load (which also promotes due content). A scheduler is preferred because
it does not depend on the owner opening the portal. The script is idempotent: a due row promoted
twice is already `PUBLISHED`, and a delivered webhook is no longer due.

Email notification is sent inline after the contact transaction commits; it is not a queue. The
adapter records `SKIPPED`/`FAILED` honestly, so a provider outage never loses the inbox row.

`/api/health` reports `dueScheduled`, `pendingWebhooks` and `failedDeliveries24h`. A failed
delivery makes `background_jobs` degraded until it is retried or accepted.

## Public cache

Public content is cached with Next's data cache under one tag, `public-content`
(`apps/web/src/lib/public-cache.ts`). The cached loaders are the public read layer:
`public-page.ts`, `public-content.ts`, `public-site.ts`, `identity.ts` and the public discovery
queries. Cache keys include the detail slug where one exists.

The tag has a **60-second** safety TTL. More importantly, every state change invalidates it:

| Change                                                                                     | Invalidation                                                        |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Create, update, publish, unpublish, archive, delete, restore, duplicate or reorder content | `revalidateTag('public-content')` + `revalidatePath('/', 'layout')` |
| Section switches, site settings                                                            | same                                                                |
| Identity, biography, languages, profile links                                              | same                                                                |
| Due scheduled rows promoted by the admin dashboard                                         | same                                                                |
| Slug change (redirect ledger)                                                              | same, plus the recorded redirect                                    |

The admin write routes call `revalidatePublicContent()` only **after** the database transaction
commits. A failed write never clears a valid cache, and a successful write cannot leave the old
public page behind.

### Safety rule

A cache entry is only ever a copy of a query whose SQL already applies visibility, soft deletion,
the `publish_state` gate and the scheduled moment. On a miss, the database decides. On a hit, the
entry was produced after such a successful query and is removed by the invalidation above. A
private or deleted row cannot become public through the cache; it can only be absent from a fresh
query or removed by an invalidation.

The live proof used in this group: publish a project, load `/projects` (entry cached), change the
title directly in PostgreSQL without invalidating (the page still shows the cached title), then
unpublish through the CMS action endpoint and reload. The project disappears, because the action
invalidated the tag.

Scheduled content that becomes due while nobody loads the dashboard can appear up to the 60-second
TTL late; this is the only deliberate staleness window. The owner can force it immediately by
running `ops:jobs` or opening the dashboard.
