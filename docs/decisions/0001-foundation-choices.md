# 0001 — Stack and repository shape (Group A)

Status: accepted.

## Context

Sub-Master A asks for a long-life foundation: one canonical identity, time-aware content, an
explicit relationship graph, media and documents, and a verification path that proves the schema
works. Later groups add authentication, the admin portal, the public design system, search and
operations.

The database decisions live in [0003](./0003-database-and-migrations.md) and the content model in
[0004](./0004-content-model.md); this record covers the shape of the application around them.

## Decisions

### Modular monolith with a Next.js application and shared packages

A single deployable keeps the admin and public areas over one database and one domain model.
Packages separate concerns without introducing a service mesh: `domain`, `config`, `utilities`,
`validation`, `database`, `security` and `apps/web`. The dependency direction is enforced by
review, not by tooling, so a layer violation is visible in the import list.

The structure of §73 lists `apps/admin`, `services/*` and `infrastructure/`; §73 and §74 both
allow simplification for a modular monolith, so the admin area is a route group inside `apps/web`
and there is no service mesh to name. Splitting physically can wait until a reason appears.

### No event layer yet (§55)

Events pay for themselves when something must happen outside the transaction that caused it: a
publish that invalidates a cache, a contact submission that sends mail to a queue. Nothing in
Groups A or B has such a side effect — an audit entry is written in the same transaction as the
change it describes. §93 forbids an event bus added for appearance, so the platform makes direct
calls and keeps the audit trail. Revisit when publishing has to notify someone or invalidate
something.

### Admin area denied by default

Before Group B, `/admin` returned 404 unless `ADMIN_AREA_ENABLED=true`, and the enabled page was
a read-only diagnostic of real database state, never an unauthenticated editor. Group B replaced
that with real authentication ([0002](./0002-authentication-and-sessions.md)); the environment
flag still gates the whole area, and a session is required on top of it.

## Consequences

- One deployable means one build and one set of environment variables. Work that cannot finish
  inside a request — scheduled publishing, mail delivery — waits for Group F, and operations
  work for Group G.
- Package boundaries are conventions held by review. Nothing prevents a stray import, so new
  code is read against the direction `domain ← config/utilities/validation ← database ← apps/web`.
- Without an event layer, every future side effect is a direct call until an ADR says otherwise.
