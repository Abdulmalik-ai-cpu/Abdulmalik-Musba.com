# Architecture overview (Group A)

## Shape of the system

One deployable Next.js application (a modular monolith) that serves two areas over one database:

- **Public area** — server-rendered pages that read published content through repositories.
- **Admin area** — reserved for the Super Admin Portal. During Group A it is a guarded,
  read-only diagnostic surface.

Both areas share the domain, configuration, validation and database packages. There is no
separate public API service, and no second source of truth.

```
Browser ──▶ Next.js (server components, route handlers)
              │
              ├─ @portfolio/config      environment, sections, navigation
              ├─ @portfolio/validation  Zod schemas (input rules)
              ├─ @portfolio/utilities   formatting and storage helpers
              │
              └─ @portfolio/database ──▶ PostgreSQL
                     ├─ migrations runner
                     ├─ repositories (public queries only)
                     └─ health checks
```

## Layers

| Layer         | Package                 | Rule                                                        |
| ------------- | ----------------------- | ----------------------------------------------------------- |
| Domain        | `@portfolio/domain`     | Types and value domains only; no I/O, no framework imports. |
| Configuration | `@portfolio/config`     | Server configuration and the section registry.              |
| Utilities     | `@portfolio/utilities`  | Pure helpers used by server and client code.                |
| Validation    | `@portfolio/validation` | Zod schemas that mirror database rules.                     |
| Persistence   | `@portfolio/database`   | SQL, migrations, repositories, health.                      |
| Delivery      | `apps/web`              | Routing, rendering, HTTP handlers.                          |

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
and that `is_current` agrees with the `ONGOING` status. Articles use the publishing lifecycle
(`DRAFT`, `IN_REVIEW`, `SCHEDULED`, `PUBLISHED`, `ARCHIVED`) instead of the record lifecycle and
require a publish moment once scheduled or published. That lifecycle is why `article` carries two
of the three checks rather than three: there is no status/`is_current` agreement to enforce.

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

## Security (Group B)

`0008_security` adds the administrative account, server-side sessions, second-factor state,
the login-attempt ledger, recovery tokens and the audit trail. `packages/security` holds the
primitives (scrypt, TOTP, tokens, AES-GCM, redaction, upload policy) and the authentication
service; `apps/web` exposes `/admin` and `/api/v1/admin` on top of it.

Every admin page validates the session in a server component layout, and every admin API handler
calls one guard that checks the session and the permission. The details — threat boundaries,
lifetimes, throttling, recovery, hardening — are in [security.md](./security.md).

## Request flow

1. A request reaches a server component or a route handler.
2. Configuration is resolved once from `process.env` (with the nearest `.env.local` loaded).
3. The handler calls a repository, which runs a single parameterised query or a small set of
   queries in `Promise.all`.
4. Rows are mapped to domain objects; dates stay ISO strings, timestamps become ISO instants.
5. Public queries always filter on visibility, soft deletion and (for articles) publication time.
6. Admin handlers validate the session cookie against the database, check the permission, then
   delegate to the same repositories. Nothing about the admin area changes the public reads.

## Deferred by decision

- **Talks, Services, Certifications, Events (D4).** Registered by the owner as out of the MVP;
  the site shows nothing for them until they are built. Awards are not deferred: D4 carries them
  as `achievement` rows with kind `AWARD`.
- **Entities owned by later groups.** `Page`, `PageSection`, `NavigationItem` and `SiteSetting`
  belong to Group C; `SEORecord` to Group E; `ContactSubmission` to Group F. They are listed in
  §27 as "may include" and adding them before their group would mean building half a feature.
- **No event layer (§55).** Nothing in Groups A or B needs a side effect outside its transaction,
  so the audit trail carries the record and no bus exists. [ADR 0001](../decisions/0001-foundation-choices.md)
  states when to revisit.

## Deliberate omissions

Group A left authentication, sessions, audit logging and the upload pipeline out on purpose;
Group B added them. Still missing by design: CMS editing forms, design-system components, search,
sitemaps, contact delivery, analytics. Media *storage* waits for the Supabase project; the upload
intake validates files and refuses to pretend otherwise.

The decisions behind the shape above are recorded one file per decision in
[`docs/decisions/`](../decisions/README.md): 0001 stack, 0002 authentication, 0003 database,
0004 content model.
