# 0011 — Testing and production audit (Group H)

Status: accepted for the repository. Production deployment remains unverified because no
production host exists.

## Context

Group H has to prove the system rather than describe it: unit, integration and end-to-end
coverage for the §64 areas, the §65 journeys and the §133 flow, plus an item-by-item audit of
§132. The repository already has a content model, a guarded portal, real PostgreSQL migrations and
a public site. The question is how the final proof is executed without creating a second test
stack or inventing success.

## Decisions

### Tests use the real persistence and delivery paths

The integration suite runs against a real PostgreSQL database rebuilt from the migrations. The
acceptance suite calls the actual route handlers, repositories, local storage adapter and public
server components. Cache primitives are the only framework seam replaced in tests, because they
require Next's request-scoped incremental cache; the production fallback is explicitly tested.

Fixtures exist only in the test database. No owner content or sample portfolio row is committed.
The acceptance flow creates its own project, media, article and contact message, then removes them
through the normal test database reset.

### One acceptance driver covers every final-flow stage

`apps/web/tests/group-h-acceptance.test.ts` is the executable form of §65 and §133. It follows
the same session, CMS, publication gate, search, contact and admin-management paths a browser
would reach. The public page components are rendered from the same loaders that serve the site.
This is application-level end-to-end coverage; provider delivery and a visual browser regression
suite are outside the application boundary and are not claimed.

### The audit records evidence and limits

`docs/audits/production-readiness.md` maps every §132 item to a test file or live observation. A
failure or missing environment is recorded as such. The absence of a production host is an open
item, not a zero-risk assumption, and the report explicitly declines to call the project complete
while that item is unverified.

## Consequences

- A green `npm run verify` proves the repository and its request paths, not a production host.
- The test command needs PostgreSQL; CI provides PostgreSQL 17, and destructive tests are guarded
  by a database-name check.
- Visual and accessibility checks are component/CSS baselines and rendered-page assertions; an
  automated axe or screenshot suite is deliberately not introduced in this group.
- The production hosting decision remains with the owner. The Docker target and deployment document
  are the reproducible path when that decision is made.
