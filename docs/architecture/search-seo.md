# Search, SEO, taxonomy and URLs (Group E)

This page records how §17, §18, §26, §50, §51, §89 and §90 are implemented. The decisions are in
[ADR 0008](../decisions/0008-search-seo-taxonomy-and-urls.md).

## Search

Public search reads one view, `public_search_document`, through
`searchPublicContent` in `packages/database/src/repositories/search.ts`.

- The view has one branch per discoverable entity: projects, research, publications, articles,
  education, experience, achievements, skills, timeline entries and pages. Every branch repeats
  the public gate (`visibility = 'PUBLIC'`, `deleted_at is null`, and `PUBLISHED` or a due
  `SCHEDULED` row). Drafts, private records and admin rows cannot be returned by any caller.
- Ranking uses PostgreSQL full-text search with the title weighted above the body. A literal
  substring check is the fallback for partial words; wildcard characters are treated literally.
- `apps/web/src/lib/public-content.ts` removes switched-off sections before the query, except for
  pages that have no section. Search itself is a section switch.
- `/search` is a plain GET form and works without JavaScript. A non-empty result page is NOINDEX,
  because it is a view of other pages.

## Taxonomy

`taxonomy_term` is the shared register for `CATEGORY`, `TAG`, `TOPIC`, `TECHNOLOGY`, `INDUSTRY`
and `CONTENT_TYPE`; `content_taxonomy` assigns terms to any CMS entity by table name and id.
Research areas and skill categories keep their dedicated registers (`research_area`,
`skill_category`) because those modules already use them; no term is defined twice.

Terms have their own visibility and soft delete. Public readers only see `PUBLIC`, undeleted
terms, and the search view includes only those terms in the searchable body. The CMS manages
terms in the Taxonomy register (`/admin/content/taxonomy_term`), and every publishable record has
a tag picker.

## SEO

`apps/web/src/lib/seo.ts` is the only metadata builder. Every public page calls it through
`pageMetadata` in `apps/web/src/lib/public-seo.ts`, which supplies the live site context.

- Each page gets a title, description, canonical path, Open Graph data and a Twitter card. The
  canonical URL is derived from the route path, never stored separately.
- Description fallback is page, then site description, then tagline, then a neutral sentence. No
  owner fact is invented.
- `robots` is the AND of the site policy, maintenance mode, the page's own `noIndex`, and a
  record's `robots_policy`. A `NOINDEX` record stays NOINDEX even while the site is INDEX.
- Structured data lives in `apps/web/src/lib/structured-data.ts` and is rendered by `JsonLd`:
  `WebSite` with a search action, `Person` for the identity, `BlogPosting` for writing,
  `CreativeWork` for projects, `ScholarlyArticle` for publications and research. Unknown fields
  are omitted rather than emitted empty.
- `robots.ts` and `sitemap.ts` are dynamic. The sitemap contains the homepage, `/about`, enabled
  listing routes and every public detail row from `listPublicSitemapEntries`; it never contains
  `/admin`, `/preview`, `/api`, a draft, or a record whose `robots_policy` is `NOINDEX`.
  `robots.ts` disallows `/admin`, `/api/` and `/preview` and can disallow the whole site when the
  owner selects NOINDEX or maintenance mode.

## URLs and permanent links

- Detail URLs stay the documented shape: `/projects/<slug>`, `/research/<slug>`,
  `/publications/<slug>`, `/writing/<slug>` (the Group D address for articles) and
  `/pages/<slug>` for custom pages. HOME and ABOUT slugs do not answer a second duplicate URL.
- `redirect` stores the permanent-link history: old path, destination, 301, note, actor and
  active flag. Changing a CMS slug inserts a row automatically in
  `recordSlugRedirect`, inside the same transaction as the content write. Reserved HOME slugs do
  not create a redirect.
- The middleware cannot open a database connection, so it reads `/api/v1/redirects/map` and
  caches the map for 30 seconds (10 seconds after a failure). A failure serves the page, never an
  error. The visitor's query string and fragment survive the redirect.
- The route aliases that reconcile the documented examples with Group D are rows:
  `/articles` → `/writing` and `/awards` → `/achievements`. Individual article URLs also have a
  Next.js alias, `/articles/:slug` → `/writing/:slug`.
- The Super Admin area has a Search and permanent links page (`/admin/seo`) where the owner can
  add a redirect, change its destination and deactivate it. Deactivation keeps the row, so the
  history survives.
