# Testing (§64, §65, §132, §133)

Group H closes the test strategy that every earlier group grew alongside its feature. The suite
uses a real PostgreSQL database, real local storage and the real route handlers; it does not
replace those dependencies with in-memory mocks.

## Test levels

| Level        | What it proves                                                                                              | Where it lives                                                                       |
| ------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Unit         | Pure domain rules, validation, formatting, markdown, security primitives and upload policy                  | `packages/*/tests`                                                                   |
| Integration  | Schema, constraints, migrations, repositories, publishing, search, SEO, contact, media, operations and APIs | `packages/database/tests`, `apps/web/tests`                                          |
| Acceptance   | The §65 journeys and §133 final flow through the real API, database, storage and public server components   | `apps/web/tests/group-h-acceptance.test.ts`                                          |
| Security     | Authorization boundaries, CSRF/origin checks, sessions, upload rejection, validation and rate limiting      | `packages/security/tests`, `apps/web/tests/*security*`                               |
| Presentation | Public component output, empty states, navigation, responsive CSS baseline and accessible markup            | `apps/web/tests/public-*.test.*`                                                     |
| Operations   | Health, error degradation, backup manifests, export scope, access-log redaction and queue handling          | `apps/web/tests/system-health.test.ts`, `packages/database/tests/operations.test.ts` |

## Commands

```bash
npm test                 # Vitest, requires TEST_DATABASE_URL with "test" in the name
npm run verify           # lint + typecheck + tests + production build + credential scan
npm run security:audit   # production dependency advisory gate
npm run audit:browser    # headless Chromium mobile/accessibility smoke check (needs chromium)
```

CI runs the same checks in `.github/workflows/verify.yml`; its `backup-restore` job separately
proves the PostgreSQL dump and restore path.

## Database safety

`tests/global-setup.ts` resets and migrates the test database once. `tests/test-database.ts`
refuses a database name that does not contain `test`, so `portfolio_dev` is never a test target.
Files run sequentially because they share one schema; each file truncates the tables it uses.

Fixtures in `packages/database/tests/helpers.ts` exist only in tests. No fixture, sample
biography, project, publication or award is committed as owner content (§80, §81). The acceptance
test creates fixture rows in the test database, not in a production database.

## Acceptance coverage

`apps/web/tests/group-h-acceptance.test.ts` covers:

- **Journey 1 and §133 visitor path:** home, about, projects listing, project detail, related
  research, search, contact page and contact form submission.
- **Journey 2 and §133 admin path:** password login, dashboard health, project creation, draft
  preview, publishing and public visibility.
- **Journey 3:** article creation, edit, image upload, SEO record, publishing and public article
  rendering with the cover image.
- **Journey 4:** project description, technologies, repository/live links, research relationship
  and linked media/document upload.
- **Journey 5:** public contact submission, authenticated inbox receipt, review, response and
  archive status.
- **Admin settings:** site settings and section switches are read and written through guarded
  endpoints.

The acceptance test executes the real route handlers, repositories, storage adapter and public
server components. It is application-level end-to-end testing: the browser is not required because
the same server-side paths are invoked directly, and provider delivery is outside the application
boundary. The separate `audit:browser` command supplies the mobile/accessibility browser check.

## What is asserted for the public presentation

- `public-routes.test.ts` verifies the route inventory, section gates and metadata usage.
- `public-components.test.tsx` renders navigation, headings, empty states, markdown escaping,
  cards, contact channels and accessible labels.
- `public-design-system.test.ts` checks the responsive breakpoint, reduced-motion/focus-visible
  baseline, skip-link target and the confirmed palette tokens.
- `scripts/browser-audit.ts` loads seven public pages in headless Chromium at a 390px viewport and
  checks one h1, the skip link and main landmark, labelled controls, image alt text and horizontal
  overflow. It is a smoke audit, not a screenshot regression suite.
- `seo.test.ts`, `crawl.test.ts` and `structured-data.test.ts` verify metadata, canonical URLs,
  robots and sitemap behaviour.
- `group-e-acceptance.test.ts` calls the middleware and catch-all handlers directly to prove a
  moved URL returns a real `301` (and a temporary move a `302`), and that search, portal and
  preview responses carry `X-Robots-Tag: noindex, nofollow`.

## Audit

The item-by-item evidence for §132 and the final §133 flow is in
[production readiness](../audits/production-readiness.md). It records the tests, live checks and
the one environment item that cannot be verified without a production host. It does not score
the project or claim an unverified success (§131).
