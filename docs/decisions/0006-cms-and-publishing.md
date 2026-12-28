# 0006 — CMS module, one publishing lifecycle and revision history

**Status:** accepted (Group C). Covers §6, §12–§16, §32–§33, §66, §76–§77, §84–§88, §107–§110.

## Context

Group B left `/admin` as a guarded, read-only diagnostic surface. Group C has to make it the
only way the public site changes: create, edit, preview, publish, schedule, archive, restore and
duplicate content, plus homepage, navigation, footer, settings and media — without code changes
and without any fabricated content (§6, §82, §81).

Two questions had to be answered before writing forms: where the rules for "a content entity"
live, and what "published" means for entities that are not articles.

## Decision

**One declarative registry drives the CMS.** `packages/database/src/admin/content-config.ts`
describes each manageable entity once: table, columns, search columns, default sort, slug column,
parent relation, whether it soft-deletes, whether it is publishable. The generic service
(`content-service.ts`) implements list, read, create, update, publish actions, delete, restore,
duplicate, reorder and revisions over that description; `packages/validation/src/cms.ts` holds the
input rules; `apps/web/src/lib/admin/registry.ts` adds labels and field descriptors for the forms.

**One publishing lifecycle for every publishable entity.** Migration `0010` replaces
`article_status` with `publish_state` (`DRAFT`, `IN_REVIEW`, `SCHEDULED`, `PUBLISHED`,
`UNPUBLISHED`, `ARCHIVED`) plus `scheduled_for` and `published_at` on `article`, `page` and every
time-aware content table. The record lifecycle (`status`) stays where it was: a project can be
`ONGOING` and a draft at the same time.

**Publishing is explicit and reversible.** `applyPublishAction` is the only writer of
`publish_state`. Publishing requires `content.publish` and a public audience; `unpublish` returns
the record to `UNPUBLISHED`; `archive` keeps the row for the owner without deleting it (§86);
soft delete sets `deleted_at` and is recoverable through `restore` (§87). Pages have no audience
column, so a missing `visibility` means "public site content" rather than "private".

**Scheduled publishing needs no worker.** Public reads treat a `SCHEDULED` record whose
`scheduled_for` has passed as public in the same query that filters drafts out
(`publishedNow()` in the public repositories), and `publishDueContent` tidies the state to
`PUBLISHED` with an `AUTO_PUBLISHED` revision the next time the dashboard or a scheduled task
runs. A browser does not have to be open, and a failed promotion leaves the row scheduled (§85).

**Every write is a revision.** `revision` stores a JSON snapshot, the acting user, the action, a
summary and the publish state at that moment, for each content entity and for page sections.
Restoring a version copies the snapshot back but never changes its publish state (§14). The
audit trail stays separate: it records who did what, and deliberately never stores content.

**The admin UI never receives a schema across the server/client boundary.** Zod objects are not
serialisable, so client components import the registry themselves and the server passes entity
keys and plain data only. This is also why no client component may import
`@portfolio/database`: the barrel pulls in `pg`.

## Consequences

- Adding a manageable entity is one registry entry, one validation schema and one UI descriptor,
  not a new page, service and route set.
- The lifecycle is uniform, so the dashboard, the list filters, the public queries and the
  revisions panel all read the same column.
- A record can be `ARCHIVED` and still carry a `PUBLISHED` snapshot in its history; the two are
  independent on purpose.
- Editors of published records save straight to the live site, because the owner is the only
  editor and every save is audited and versioned. If a second editor is ever added, edits to
  published records should move them to `IN_REVIEW`.
- Scheduled publication depends on either a read (any public request) or the promotion pass;
  there is no cron in this repository yet, so the promotion pass runs on dashboard load.
