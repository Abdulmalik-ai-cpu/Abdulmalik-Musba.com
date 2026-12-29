# 0008 — Search, SEO, taxonomy and permanent links

Status: accepted for Group E.

## Decision

1. **Search is a view, not an index table.** `public_search_document` repeats the public gate in
   every branch and ranks with PostgreSQL full-text search. There is no refresh step to forget,
   and a private row cannot leak through a stale index.
2. **Taxonomy is one register plus one assignment table.** `taxonomy_term` covers categories,
   tags, topics, technologies, industries and content types. `research_area` and `skill_category`
   stay as their own reusable registers because the research and skills modules already own them.
3. **SEO is one builder.** `buildPageMetadata` supplies canonical, Open Graph, Twitter and robots
   data. Per-record `seo_title`, `seo_description` and `robots_policy` columns are optional
   overrides; the route path remains the canonical URL.
4. **Permanent links are rows.** A slug change inserts a 301 row in the same transaction as the
   content write. Middleware reads a cached public map because it cannot reach PostgreSQL.
   Inactive rows are kept so the history is visible.
5. **Route aliases are configuration, not content.** The documented `/articles` and `/awards`
   addresses are seeded redirect rows; the `/articles/:slug` alias is a Next.js redirect.

## Consequences

- Search quality is bounded by the view's text fields and English stemming (D3). Adding an entity
  means adding a branch and a section label, not a new search service.
- A redirect map is eventually consistent for at most 30 seconds after a change. A failed fetch
  serves the page; it never breaks navigation.
- Per-record SEO fields exist on every publishable table, but only records with their own page
  (project, research, publication, article, page) can apply them to metadata. Listing-only
  entities keep the fields for future detail routes.
- The sitemap and robots routes are dynamic so a publish or a policy change appears without a
  redeploy.
