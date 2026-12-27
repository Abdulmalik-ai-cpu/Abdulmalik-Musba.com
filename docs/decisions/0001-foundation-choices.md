# 0001 — Foundation choices (Group A)

Status: accepted.

## Context

Sub-Master A asks for a long-life foundation: one canonical identity, time-aware content, an
explicit relationship graph, media and documents, and a verification path that proves the
schema works. Later groups add authentication, the admin portal, the public design system,
search and operations.

## Decisions

### Modular monolith with a Next.js application and shared packages

A single deployable keeps the admin and public areas over one database and one domain model.
Packages separate concerns without introducing a service mesh: `domain`, `config`, `utilities`,
`validation`, `database`, and `apps/web`. The dependency direction is enforced by review, not by
tooling, so a layer violation is visible in the import list.

### SQL migrations as the schema source of truth

The database carries the invariants that matter for a long-life system: period validity,
current-state consistency, visibility domains, unique slugs among live rows, case-insensitive
DOIs, single-owner links, article publishing time. Application code mirrors those rules; it does
not invent them. Migrations are plain SQL, numbered, transactional and checksummed.

### Repository layer over a minimal SQL port

Repositories accept a `SqlExecutor` interface rather than importing `pg` directly. This keeps
queries testable against a real PostgreSQL instance, lets a script or route supply its own pool,
and leaves room to swap drivers without touching query code.

### Value domains declared twice, verified once

TypeScript string unions and PostgreSQL enums must agree. Instead of generating types, the test
suite compares every enum's labels and order with its TypeScript counterpart, so drift fails CI.

### Public reads are filtered at the query

There is no "publish" flag applied after loading. Every public repository filters visibility,
soft deletion and publication time in SQL. A draft cannot be rendered by mistake.

### Honest empty states

The owner's identity is not committed as fixtures. Without a `person` row, the homepage states
that nothing is published yet. Without a database, health returns 503 and the page states the
content source is not connected. No placeholder biography or sample project is shipped.

### Admin area denied by default

Authentication belongs to Group B. Until then, `/admin` returns 404 unless
`ADMIN_AREA_ENABLED=true`, and the enabled page is a read-only diagnostic of real database state,
never an unauthenticated editor.

### Postgres `DATE` stays a calendar string

`pg` parses `date` columns into JavaScript `Date` objects at local midnight, which silently
shifts calendar dates across time zones. The client registers a parser that keeps
`YYYY-MM-DD` strings, matching the domain and the validation layer.

## Consequences

- Adding an entity means a migration, a value domain, a Zod schema, a repository function and
  tests; the workflow document describes the sequence.
- Schema changes must roll forward; editing an applied migration fails the runner.
- Integration tests require a PostgreSQL database whose name contains `test`.
- Authentication, audit logging and upload handling remain absent until their groups land.
