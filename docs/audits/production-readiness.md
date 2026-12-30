# Production readiness audit (§132, §133)

Status: **audit performed; one production-environment item remains unverified.**

This is a work record, not a completeness score. It records what was executed, what the tests and
live checks observed, and what was not verified. No result below is inferred from a successful
build alone (§131).

## Environment and method

- Repository: `Abdulmalik-Musba.com`, after Groups A–G.
- Database: PostgreSQL 17 for the restore proof; the application and test suites use the local
  PostgreSQL test/development databases described in the README.
- Application: Next.js 15 production build, served on port 12000.
- Tests: `npm test` / `npm run verify` against real PostgreSQL.
- Acceptance driver: `apps/web/tests/group-h-acceptance.test.ts` invokes the real route handlers,
  repositories, local storage and public server components as one flow.
- Live checks: `curl` against the running production build, plus `npm run audit:browser` in
  headless Chromium at a 390px viewport.
- Production host: intentionally absent. The owner deleted the former Vercel project; no
  replacement host was created during this audit.

## §132 matrix

| Area           | Requirement        | Result                         | Evidence                                                                                                                                                                                                                                                                                              |
| -------------- | ------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public         | navigation works   | Pass                           | `public-nav.test.ts`; `public-components.test.tsx` marks the current section and renders external links safely; live `/` returned `200`.                                                                                                                                                              |
| Public         | pages load         | Pass                           | `public-routes.test.ts`; live `/`, `/about`, `/education`, `/experience`, `/research`, `/publications`, `/projects`, `/skills`, `/achievements`, `/writing`, `/timeline`, `/contact`, `/search?q=retrieval`, `/robots.txt`, `/sitemap.xml` and `/api/health` all returned `200`.                      |
| Public         | data is real       | Pass                           | Production is content-empty by design: no fixture or invented owner content is committed. Every rendered row comes from the database; the acceptance test uses isolated test rows. Empty states are tested.                                                                                           |
| Public         | links work         | Pass                           | `public-links.test.ts`; component tests assert internal/external hrefs and safe external attributes; a live crawl of 13 public pages found 4 internal links and 0 failures; the acceptance test follows project, research, search and contact links.                                                  |
| Public         | forms work         | Pass                           | `contact-api.test.ts` covers accepted, invalid, honeypot, too-fast, cross-site and rate-limited submissions; `group-h-acceptance.test.ts` submits and manages a real message.                                                                                                                         |
| Public         | search works       | Pass                           | `search.test.ts`; `group-h-acceptance.test.ts` finds the published project through `searchPublicContent` and renders `/search?q=Acceptance+retrieval`.                                                                                                                                                |
| Public         | mobile layout      | Pass                           | `npm run audit:browser` loaded 7 public pages at 390px: no horizontal overflow, one h1, skip link and main landmark on every page; `public-design-system.test.ts` covers the CSS baseline.                                                                                                            |
| Public         | SEO works          | Pass                           | `seo.test.ts`, `crawl.test.ts`, `structured-data.test.ts`; live `/robots.txt` and `/sitemap.xml` returned `200`; metadata/SEO record override tested.                                                                                                                                                 |
| Public         | accessibility      | Pass                           | `npm run audit:browser` found no unlabelled fields or images without alt text on 7 pages; `public-components.test.tsx` verifies labels, current-page state, empty-state `role`, heading structure and safe links; `public-design-system.test.ts` verifies focus/reduced motion/skip target.           |
| Admin          | login works        | Pass                           | `auth-service.test.ts`, `admin-api.test.ts`; `group-h-acceptance.test.ts` logs in through `/api/v1/admin/auth/login` and uses the session cookie.                                                                                                                                                     |
| Admin          | authorization      | Pass                           | `admin-route-guards.test.ts` checks every admin handler for a guard and every mutation for origin checking; `admin-api.test.ts`, `admin-content-api.test.ts` and `admin-contact-api.test.ts` exercise 401/403 boundaries.                                                                             |
| Admin          | CRUD               | Pass                           | `cms.test.ts`, `admin-content-api.test.ts`; acceptance creates, reads, updates and publishes a project and article, uploads media and links it.                                                                                                                                                       |
| Admin          | publishing         | Pass                           | `cms.test.ts` lifecycle/revision tests; `admin-content-api.test.ts` draft/publish/public visibility; acceptance previews a draft then publishes it.                                                                                                                                                   |
| Admin          | media              | Pass                           | `admin-api.test.ts` rejects unsafe files and stores a real image; acceptance uploads image and PDF and serves the public image with `200`, `image/png` and a public cache policy.                                                                                                                     |
| Admin          | contact management | Pass                           | `admin-contact-api.test.ts`; acceptance lists the submitted message and moves it through `READ`, `RESPONDED` and `ARCHIVED` with audit evidence.                                                                                                                                                      |
| Admin          | audit logs         | Pass                           | `auth-service.test.ts`, `cms.test.ts`, `admin-contact-api.test.ts`; acceptance checks `MEDIA_UPLOADED` and `CONTACT_STATUS_CHANGED`.                                                                                                                                                                  |
| Admin          | settings           | Pass                           | Acceptance test reads/writes site settings and section switches through guarded endpoints; `public-*` tests verify navigation and section gating.                                                                                                                                                     |
| Infrastructure | database           | Pass                           | `schema.test.ts`, `constraints.test.ts`, repository suites; `npm run db:status` showed all 13 migrations applied.                                                                                                                                                                                     |
| Infrastructure | storage            | Pass                           | Local storage driver is used by upload and media-serving tests; the acceptance test reads the stored bytes back from the public media route.                                                                                                                                                          |
| Infrastructure | deployment         | **Not verified in production** | Production host is intentionally absent. A root `vercel.json` configures one `app` container service; the Docker image builds, starts as a non-root user and answers `/api/health` with `200`, and a local production server also answers. No public production deployment exists to declare healthy. |
| Infrastructure | backups            | Pass                           | `ops:backup` + `ops:backup:verify` on PostgreSQL 17: 13 migrations, all 48 content counts matched, disposable database dropped. CI repeats this in `backup-restore`.                                                                                                                                  |
| Infrastructure | monitoring         | Pass (local)                   | `system-health.test.ts` and live `/api/health`: database, application, storage and jobs `ok`, adapters `not_configured`, errors `ok`; an injected error degrades health.                                                                                                                              |
| Infrastructure | logs               | Pass                           | `access-log.test.ts` asserts one redacted API line, request id and no query/header/body content; live API log observes method/path only.                                                                                                                                                              |
| Infrastructure | security controls  | Pass                           | `security-cookies.test.ts`, `auth-service.test.ts`, `upload-policy.test.ts`, `contact-api.test.ts`; live responses carry CSP nonce, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, Referrer-Policy and Permissions-Policy.                                                                        |

## §65 critical journeys

| Journey                | Result | Evidence                                                                                                                        |
| ---------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 1 — Visitor            | Pass   | Acceptance test renders home, about, projects list/detail, related research, search and contact; contact API accepts a message. |
| 2 — Super Admin        | Pass   | Login, dashboard, draft project, preview, publish and public visibility in the acceptance test.                                 |
| 3 — Article publishing | Pass   | Acceptance test creates, edits, uploads a cover, writes an SEO record, publishes and renders the public article.                |
| 4 — Project management | Pass   | Acceptance test adds description, technologies, repository/live links, media, document and related research.                    |
| 5 — Contact            | Pass   | Acceptance test submits, reads in the inbox, marks read/responded/archived and confirms the audit entry.                        |

## §133 final acceptance flow

`group-h-acceptance.test.ts` executes every stage in order:

1. Super Admin login.
2. Dashboard load with real health figures.
3. Project creation with real content.
4. Image and PDF upload.
5. External repository/live links.
6. Draft saved and previewed from stored content.
7. Publish action.
8. Public project listing and detail page.
9. Related research, technologies and media.
10. Public search hit.
11. Contact form submission.
12. Admin inbox receipt.
13. Contact review and archive.

The article test adds the §65 Journey 3 stages and verifies the media and SEO path.

## Honest limits

- **Production deployment is not verified.** The former Vercel project was deleted deliberately
  by the owner. A replacement host was not selected. The local container and production server
  are useful evidence for the artifact, not for a live production service.
- The audit does not include a screenshot visual-regression suite or a full automated axe scan.
  Its browser evidence is the mobile/accessibility smoke audit (`npm run audit:browser`) plus the
  component/CSS test baseline and rendered-page checks.
- The high PostCSS advisory nested in Next 15 remains an owner decision; the critical-only
  dependency gate passes.
- There is no paid scheduler attached to `ops:jobs` or the backup commands. Their execution is
  reproducible; scheduling is a host responsibility.

Because one §132 item is not verified, this audit does **not** claim that the whole project is
complete.
