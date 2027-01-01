# Architecture overview

## Shape of the system

One deployable Next.js application (a modular monolith) that serves two areas over one database:

- **Public area** — server-rendered pages that read published content through repositories.
- **Admin area** — the Super Admin Portal: the only place content is written, published and
  configured (§6, §32). Every page and API call passes the Group B guard.

Both areas share the domain, configuration, validation and database packages. There is no
separate public API service, and no second source of truth.

```
Browser ──▶ Next.js (server components, route handlers)
              │
              ├─ @portfolio/config      environment, sections, navigation
              ├─ @portfolio/validation  Zod schemas (input rules)
              ├─ @portfolio/utilities   formatting and storage helpers
              │
              ├─ @portfolio/security    sessions, permissions, upload policy
              ├─ @portfolio/integrations email and webhook adapters
              └─ @portfolio/database ──▶ PostgreSQL
                     ├─ migrations runner
                     ├─ repositories (public queries only)
                     ├─ admin/content-service (registry-driven CMS, §12–§14)
                     └─ health checks
```

## Layers

| Layer         | Package                   | Rule                                                        |
| ------------- | ------------------------- | ----------------------------------------------------------- |
| Domain        | `@portfolio/domain`       | Types and value domains only; no I/O, no framework imports. |
| Configuration | `@portfolio/config`       | Server configuration and the section registry.              |
| Utilities     | `@portfolio/utilities`    | Pure helpers used by server and client code.                |
| Validation    | `@portfolio/validation`   | Zod schemas that mirror database rules.                     |
| Integrations  | `@portfolio/integrations` | Adapter contracts and optional providers; no database I/O.  |
| Persistence   | `@portfolio/database`     | SQL, migrations, repositories, health.                      |
| Delivery      | `apps/web`                | Routing, rendering, HTTP handlers.                          |

Repositories accept a `SqlExecutor` (a minimal `query` port), so a route handler, a script or a
test can supply a pool without the query code depending on `pg`.

## Data model

### Identity (§8)

- `person` — singleton row (unique constraint), with an optional public profile image.
- `person_biography` — short and long biography, versioned; exactly one current row per kind.
- `person_language` — languages with BCP 47 codes and proficiency.
- `external_profile` — GitHub, ORCID, LinkedIn, Scholar and similar profiles, each with
  visibility and an http(s) URL check.

### Registers

- `organization` — institutions, employers, publishers, funders.
- `research_area`, `skill_category` — taxonomy registers used for filtering.

### Time-aware content (§7)

`education`, `experience`, `role`, `research_project`, `project`, `publication`, `skill`,
`achievement`, `article`, `timeline_entry`. Every table carries:

`start_date`, `end_date`, `is_current`, `status`, `display_order`, `visibility`,
`is_featured`, `evidence_url`, plus `created_at`, `updated_at`, `deleted_at`.

Database checks enforce that `end_date >= start_date`, that a current record has no end date,
and that `is_current` agrees with the `ONGOING` status. Every table carries a publishing lifecycle as well:
`publish_state` (`DRAFT`, `IN_REVIEW`, `SCHEDULED`, `PUBLISHED`, `UNPUBLISHED`, `ARCHIVED`) with
`scheduled_for` and `published_at`. `article` has no record lifecycle, which is why it carries two
of the three time-aware checks rather than three: there is no status/`is_current` agreement to
enforce. See [ADR 0006](../decisions/0006-cms-and-publishing.md).

### Role (§7)

`role` is the position — title, optional home organization, description and the full §7 field
set. `experience` is the contract that filled it: employer, employment type, what was done. A
position can outlive one contract, so several stints may link the same role; a stint either links
a role or writes its own `role_title`, never both, and the database enforces that with a check.
The display title is therefore `coalesce(role.title, experience.role_title)`. Roles carry their
own media and external links through the same guarded tables. See
[ADR 0005](../decisions/0005-role-register.md).

### Relationships (§19)

Explicit join tables with foreign keys: `project_research`, `project_publication`,
`experience_project`, `project_skill`, `publication_research`, `achievement_project`,
`research_project_area`. A stint points at the position it filled through `experience.role_id`. `media_link` and `external_link` are polymorphic-with-guard: a check
constraint guarantees each row belongs to exactly one owner record.

### Media and documents (§15, §16, §37)

`media_asset` stores bucket, path, MIME type, size, checksum and visibility. `document` wraps one
media asset with a document kind and a dedicated visibility domain that has no `UNLISTED` state.

## CMS module (Group C)

`0010_content_management` adds the managed site structure and history:

- `page` — a managed page with kind (`HOME`, `ABOUT`, …), hero fields and a slug.
- `page_section` — an ordered block inside a page (hero, featured projects, biography, …) with
  an optional limit and CTA; page sections delete outright instead of soft-deleting.
- `navigation_item` — menus (`PRIMARY`, `FOOTER`, …), destination, order, visibility.
- `site_setting` — singleton site name, tagline, copyright, robots policy, maintenance mode.
- `section_setting` — the per-section switches of §107, seeded with the registry defaults.
- `revision` — JSON snapshot per content write with actor, action, summary and publish state.

The CMS itself is generic: `packages/database/src/admin/content-config.ts` declares each
manageable entity (table, columns, search, sort, slug, parent, soft delete, publishable) and
`content-service.ts` implements list, read, create, update, publish actions, delete, restore,
duplicate, reorder and history over that declaration. `packages/validation/src/cms.ts` holds the
input rules, and `apps/web/src/lib/admin/registry.ts` maps entities to labels and field
descriptors for the forms.

Public reads treat a `SCHEDULED` row whose moment has passed as published inside the same query
that hides drafts, and `publishDueContent` promotes the state on the next dashboard load, so no
worker is required (§85).

Client components import the registry themselves; the server passes entity keys, not Zod
schemas, and no client bundle may import `@portfolio/database` (it pulls in `pg`).

## Security (Group B)

`0008_security` adds the administrative account, server-side sessions, second-factor state,
the login-attempt ledger, recovery tokens and the audit trail. `0014_supabase_auth` links the
account to Supabase Auth; new passwords are owned there, while legacy local scrypt rows remain
transition-only. `packages/security` holds the primitives (Supabase Auth adapter, TOTP, tokens,
AES-GCM, redaction, upload policy) and the authentication service; `apps/web` exposes `/admin`
and `/api/v1/admin` on top of it.

Every admin page validates the session in a server component layout, and every admin API handler
calls one guard that checks the session and the permission. The details — threat boundaries,
lifetimes, throttling, recovery, hardening — are in [security.md](./security.md).

## Public website (Group D)

`apps/web/src/app/(public)` holds every public route: `/`, `/about`, `/education`, `/experience`,
`/research`, `/projects`, `/publications`, `/skills`, `/achievements`, `/writing` and its article
pages, `/timeline`, `/contact` and the managed `pages/[slug]` route. Each page is a server
component that calls one loader in `apps/web/src/lib` — `public-page.ts` for listings,
`public-content.ts` for detail pages, `public-site.ts` for navigation and settings, `identity.ts`
for the canonical identity — and renders it with the components in `apps/web/src/components/public`.

Three rules keep the layer honest:

- **Published content only.** Repositories filter `visibility`, `deleted_at` and the publishing
  gate; a section switched off in the CMS serves 404 from its route (§20, §109).
- **Empty over invented.** Loaders return `ready`, `unavailable` or `not-configured`, and the page
  renders an empty state or the unavailable panel. No placeholder rows (§130).
- **One h1, escaped markup, tokens only.** `PageHeader` owns the h1, `markdown.ts` escapes before
  it emits tags, and `public.css` composes the §24 palette from `globals.css`.

`apps/web/tests/public-*.test.ts` cover the presenters, markdown renderer, timeline merge,
navigation fallback and the route guards; `public-components.test.tsx` renders the components.

## Contact, notifications, analytics and integrations (Group F)

`0012_contact_notifications_analytics_integrations` adds the private contact inbox, notification
deliveries, the webhook queue, adapter switches and first-party analytics. The public
`POST /api/v1/contact` route validates input, checks the request origin, applies the honeypot,
fill-time, rate-limit and optional Turnstile checks, then writes the message and an in-app
notification in one transaction (§43). Email and webhook delivery happen after that commit, so a
provider outage cannot lose the message.

- **One inbox.** `contact_message` is readable only through the Super Admin API and pages. Status
  moves through `NEW`, `READ`, `IN_PROGRESS`, `RESPONDED`, `ARCHIVED` and `SPAM`; every change is
  audited and the raw IP address is never stored.
- **Adapters, not dependencies.** `packages/integrations` defines the email and webhook contracts;
  `packages/database` stores whether an adapter is enabled and its last status, while secrets stay
  in the environment. `/admin/integrations` switches each adapter off independently.
- **Webhook durability.** Contact events are queued in `webhook_delivery`; the HTTP adapter signs
  the timestamp and exact body with HMAC-SHA256, retries with bounded backoff, and the admin retry
  endpoint processes due rows.
- **Privacy-first analytics.** Page views store a path, an optional referrer host and a daily
  visitor HMAC — no cookie, no raw IP, no query string. The public beacon is rendered only while
  the analytics adapter is enabled; `/admin/analytics` says "not connected" otherwise and never
  fills the gap with zeroes.
- **Out of scope by design.** AI assistants, MCP tools, SDKs and public CLIs are not implemented.
  The §40–§41 and §96–§98 boundaries remain documented rather than faked.

## Operations (Group G)

`0013_operations` adds the private `error_event` ledger. Operations stays inside the monolith:
`apps/web/src/lib/system-health.ts` probes the database, storage, adapters, job queues and recent
errors; `/api/health` is the machine contract and `/admin/health` the owner view.
`apps/web/src/instrumentation.ts` records uncaught request errors, and
`apps/web/src/lib/observability/error-reporting.ts` records handled API failures without request
content.

Public reads are cached under one `public-content` tag in `apps/web/src/lib/public-cache.ts`.
Every CMS, settings, section and identity write invalidates that tag after commit, so an
unpublished record cannot remain public through the cache. A 60-second TTL is only a safety net.
The database query still applies visibility, deletion and the publishing gate on every miss.

`scripts/ops-*.ts` and `scripts/export-content.ts` are the operational CLI surface:
`ops:backup`/`ops:backup:verify`/`ops:restore` for the tested dump, `ops:jobs` for scheduled
publication and queued webhooks, and `export:content` for the portable JSON export that the admin
endpoint also serves. Details and the current Vercel single-container deployment shape are in
[deployment](../operations/deployment.md), [backup and recovery](../operations/backup-and-restore.md),
[monitoring](../operations/monitoring-and-health.md), [jobs and caching](../operations/jobs-and-caching.md)
and [content portability](../operations/content-portability.md).

## Testing and production audit (Group H)

The final proof is executable. `apps/web/tests/group-h-acceptance.test.ts` drives the §133 flow
through the real route handlers, PostgreSQL repositories, local storage adapter and public server
components. It covers the §65 visitor, admin, article, project and contact journeys, plus site
settings and section switches. Other suites provide the unit, integration, security, SEO,
accessibility and responsive-CSS evidence described in
[testing](../development/testing.md).

The audit in [production readiness](../audits/production-readiness.md) maps every §132 item to a
test or live observation. It explicitly leaves production deployment unverified because the
former Vercel project was deleted by the owner. A root `vercel.json` now configures one container
service, but no local result is presented as a production deployment (§131).

## Request flow

1. A request reaches a server component or a route handler.
2. Configuration is resolved once from `process.env` (with the nearest `.env.local` loaded).
3. The handler calls a repository, which runs a single parameterised query or a small set of
   queries in `Promise.all`.
4. Rows are mapped to domain objects; dates stay ISO strings, timestamps become ISO instants.
5. Public queries always filter on visibility, soft deletion, `publish_state` and the scheduled
   moment.
6. Admin handlers validate the session cookie against the database, check the permission, then
   delegate to the same repositories. Nothing about the admin area changes the public reads.

## Deferred by decision

- **Talks, Services, Certifications, Events (D4).** Registered by the owner as out of the MVP;
  the site shows nothing for them until they are built. Awards are not deferred: D4 carries them
  as `achievement` rows with kind `AWARD`.
- **Later-group entities.** `SEORecord` and `ContactSubmission` were added by Groups E and F.
  Nothing else from §27 is registered before a group builds its full feature.
- **No event layer (§55).** Nothing in Groups A or B needs a side effect outside its transaction,
  so the audit trail carries the record and no bus exists. [ADR 0001](../decisions/0001-foundation-choices.md)
  states when to revisit.

## Deliberate omissions

Group A left authentication, sessions, audit logging and the upload pipeline out on purpose;
Group B added them; Group C added the portal and the CMS; Group D added the public design system
and the content pages; Group E added search, sitemaps and structured SEO records; Group F added
the contact inbox, notifications, analytics and integrations. Still missing by design: the
operations work in Group G and the testing/production audit in Group H. AI, MCP, SDK and public
CLI surfaces remain unbuilt. Media storage still runs on the local filesystem adapter until the
Supabase project exists, and production hosting remains an owner decision.

The decisions behind the shape above are recorded one file per decision in
[`docs/decisions/`](../decisions/README.md): 0001 stack, 0002 authentication, 0003 database,
0004 content model, 0005 role register, 0006 CMS and publishing, 0007 public rendering,
0008 search and URLs, 0009 contact and integrations, 0010 infrastructure and operations, and
0011 testing and production audit.
