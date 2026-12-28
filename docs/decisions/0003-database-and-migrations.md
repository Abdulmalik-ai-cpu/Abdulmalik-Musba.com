# 0003 — Database, migrations and typed boundaries

Status: accepted. Sections: §28, §103, §104, §119.

## Context

A personal platform that must live for decades cannot afford a schema that drifts from the code,
nor a codebase that hides the database behind an abstraction nobody can read. The database is the
part that outlives every framework, so the invariants live there first.

## Decisions

### SQL migrations are the schema source of truth

The database carries the invariants that matter for a long-life system: period validity,
current-state consistency, visibility domains, unique slugs among live rows, case-insensitive
DOIs, single-owner links, article publishing time. Application code mirrors those rules; it does
not invent them. Migrations are plain SQL, numbered, transactional and checksummed in
`schema_migrations`, so history cannot be rewritten by accident.

### Repository layer over a minimal SQL port

Repositories accept a `SqlExecutor` interface rather than importing `pg` directly. This keeps
queries testable against a real PostgreSQL instance, lets a script or route supply its own pool,
and leaves room to swap drivers without touching query code. Every query is parameterised; no
value is interpolated into SQL.

### Value domains declared twice, verified once

TypeScript string unions and PostgreSQL enums must agree. Instead of generating types, the test
suite compares every enum's labels and order with its TypeScript counterpart
(`packages/database/tests/schema.test.ts`), so drift fails CI. The same reasoning applies to Zod
schemas in `packages/validation`: they mirror the database rules so the API rejects what the
database would reject, instead of translating one error into the other.

### Postgres `DATE` stays a calendar string

`pg` parses `date` columns into JavaScript `Date` objects at local midnight, which silently shifts
calendar dates across time zones. The client registers a parser that keeps `YYYY-MM-DD` strings,
matching the domain and the validation layer. Instants (`timestamptz`) stay `Date` objects and
are serialised as ISO strings.

## Consequences

- Adding an entity means a migration, a value domain, a Zod schema, a repository function and
  tests; `docs/development/workflow.md` describes the sequence.
- Schema changes must roll forward; editing an applied migration fails the runner.
- Integration tests require a PostgreSQL database whose name contains `test`; the helper refuses
  anything else, because it truncates tables.
- A rule that cannot be expressed as a constraint is written in the test suite, not in a comment.
