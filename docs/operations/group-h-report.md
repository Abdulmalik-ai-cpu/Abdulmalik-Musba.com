# Group H implementation report

Scope: Sub-Master H — testing, documentation and production audit. This report is a work record.
It records the test evidence and the one production-environment item that remains open; it is not
a completeness score.

## Change manifest

### CREATE

| Path                                                  | Why                                                                  |
| ----------------------------------------------------- | -------------------------------------------------------------------- |
| `apps/web/tests/group-h-acceptance.test.ts`           | §65/§133 journeys through real handlers, database, storage and pages |
| `docs/development/testing.md`                         | §64 test strategy, commands, database safety and coverage            |
| `docs/audits/production-readiness.md`                 | §132/§133 evidence matrix and honest limits                          |
| `docs/decisions/0011-testing-and-production-audit.md` | The testing/audit boundary and evidence rule                         |
| `scripts/browser-audit.ts`                            | Mobile/accessibility Chromium smoke audit for public pages           |

### MODIFY

| Path                            | Change                                                     |
| ------------------------------- | ---------------------------------------------------------- |
| `README.md`, `AGENTS.md`        | Group H status, testing commands and audit references      |
| `docs/architecture/overview.md` | Group H section and audit links                            |
| `docs/decisions/README.md`      | ADR 0011 index entry                                       |
| `docs/development/workflow.md`  | Link to the test strategy                                  |
| `docs/operations/README.md`     | Link to the Group H report and production audit            |
| `docs/operations/deployment.md` | Point at the current audit status for the hosting decision |
| `package.json`                  | Add the `audit:browser` command                            |

### DELETE

None. No route, table, migration, content row or owner data was deleted.

### DO NOT TOUCH

- Applied migrations `0001`–`0013` and their checksums.
- Owner content: no biography, project, publication, achievement or media fixture is committed.
- D1–D6 confirmed decisions and the §24 palette.
- Group G's operational behavior and evidence.
- Production secrets, Vercel project state and production databases. No production change was
  made during this audit.

## Acceptance checklist

| Criterion                                    | Status                  | Evidence                                                                                                                                                                                           |
| -------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All critical journeys in §65 pass end to end | **Met**                 | `group-h-acceptance.test.ts` covers visitor, admin, article, project and contact journeys through the real handlers, repositories, storage and public renderers.                                   |
| Every item in §132 is verified, not assumed  | **One item unverified** | The audit matrix in `docs/audits/production-readiness.md` records each item. Deployment is not verified because no production host exists; the local container and production server are verified. |
| The full flow in §133 succeeds               | **Met**                 | The acceptance test executes login → dashboard → create project → content → media → external link → draft → preview → publish → public page → search → contact → inbox → review → archive.         |
| Documentation and ADRs match what was built  | **Met**                 | New testing and audit documents, ADR 0011, README, AGENTS, architecture overview and operations links describe the implemented behavior and the open hosting decision.                             |

## Verification run

- `npm run db:status`: 13 migrations applied (`0001`–`0013`).
- `npm test`: full Vitest suite including the new acceptance tests — 418 tests across 41 files.
- `npm run verify`: lint, all workspace type checks, 418 tests, Next 15 production build
  (89 route entries) and the credential scan (368 text files).
- `npm run security:audit`: critical-only gate passes; the known Next/PostCSS high advisory remains
  documented for an owner decision.
- Live `/api/health`: `200`, database/application/storage/jobs/errors `ok`, adapters
  `not_configured`.
- Live public pages: `/`, `/about`, `/education`, `/experience`, `/research`, `/publications`,
  `/projects`, `/skills`, `/achievements`, `/writing`, `/timeline`, `/contact`,
  `/search?q=retrieval`, `/robots.txt`, `/sitemap.xml` and `/api/health` all return `200`.
- Live internal links: 13 public pages, 4 discovered internal links, 0 failures.
- `npm run audit:browser`: 7 public pages at 390px, one h1 each, skip link and main landmark,
  0 unlabelled fields, 0 images without alt and 0 horizontal overflow.
- Production build: 89 route entries.
- Live admin boundary: `/admin` redirects to the login page; `/api/v1/admin/session` returns `401`
  without a session.
- Security headers observed live: CSP with nonce, HSTS, `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, Referrer-Policy and Permissions-Policy.
- Docker target: image built and container health endpoint returned `200`.

## Open item

The only unverified §132 item is **production deployment**. The former Vercel project was deleted
intentionally by the owner, and no replacement host has been selected. The repository contains a
verified local container target, health contract, migration sequence and rollout/rollback
documentation. A production host still needs an owner decision before the project can claim that
criterion.
