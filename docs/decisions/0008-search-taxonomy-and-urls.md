# 0008 — Search, taxonomy, SEO and permanent URLs

Status: accepted.

## Context

Group E adds the discovery layer (§17, §18, §26, §50, §51, §89, §90): visitors must be able to
search the site, every content type must share one vocabulary instead of inventing tags, every
public page needs a title, a description, a canonical URL and Open Graph data, crawlers need a
sitemap and a robots policy, and a URL that has been public must keep working after it changes.

The public site already reads published content through repositories (0007). The question here is
where the discovery rules live so that search, metadata, tags and redirects cannot drift from the
visibility rules the pages already enforce.

## Decisions

### Search reads the same rows the pages read

`packages/database/src/repositories/search.ts` runs one query per search over a stored
`search_vector` column on each public content table (`project`, `publication`, `article`,
`research_project`, `experience`, `education`, `achievement`, `skill`). The vectors are
generated columns built from immutable functions, so they maintain themselves on write and the GIN
index cannot fall out of date. There is no second index, no external search service and no
denormalised copy: a record the public pages refuse to render cannot appear in results.

Every branch of the query applies the same gate as the listings — `deleted_at is null`,
`visibility = 'PUBLIC'`, and `publish_state = 'PUBLISHED'` or a `SCHEDULED` record whose moment has
passed. A draft or private row is excluded before ranking happens, not filtered afterwards (§20,
§23). A blank query with no tag returns nothing: an empty search is a listing, and listings already
exist.

### One taxonomy, one join table per content type

`taxonomy_term` holds categories, tags, topics, technologies, industries and content types,
separated by `kind` rather than by six tables. `parent_id` lets a tag sit under a topic; the parent
check keeps a term from parenting itself. Uniqueness is per kind on both slug and lower-cased name,
so `/search?term=knowledge-graph` is unambiguous.

Each content type keeps its own join table (`project_taxonomy`, `article_taxonomy`, …) with real
foreign keys and cascade deletes. A single polymorphic join table would be smaller, but it cannot
express those keys, and the portal would have to police orphans by hand (§28).

`research_area` stays as it is (0004): it carries relationships and has its own page, so it is not
part of the generic vocabulary.

### One metadata pipeline, with the strictest rule winning

`apps/web/src/lib/seo.ts` builds metadata for every public page. Authority runs portal `seo_record`
→ page values → site settings, and indexing takes the strictest answer of the three: a page asking
for NOINDEX, or a site switched to NOINDEX, beats any record. A missing record means the page uses
its own title and description; nothing is invented to fill the gap.

Canonical URLs are absolute when the deployment knows its origin (`NEXT_PUBLIC_SITE_URL`) and
relative when it does not. A guessed host would be worse than a relative link, so the code never
invents one.

`structured-data.ts` emits JSON-LD as data, never as pasted strings: `Person` and `WebSite` (with
`SearchAction`) site-wide, then `BlogPosting`, `ScholarlyArticle`, `CreativeWork` and
`BreadcrumbList` per page type. Publications have their own `/publications/<slug>` detail page so
the `ScholarlyArticle` payload has a canonical URL, and search hits link there instead of to the
publisher. The builders are pure and tested; the React component only
serialises them.

### Search pages are NOINDEX, and the sitemap is built from the same rules

`/search` sets `noindex, nofollow` through both metadata and the `X-Robots-Tag` header: every hit
already has a canonical page, and indexing `?q=…` would mint an unbounded set of duplicates (§89).
The same header marks the portal, previews and internal APIs.

`sitemap.xml` and `robots.txt` are route handlers rendered per request, so a newly published record
appears without a rebuild. `lib/crawl.ts` builds both as pure functions so the policy is testable:
a URL is offered only when its section is enabled and its `seo_record` neither marks it NOINDEX nor
canonicalises it elsewhere. Detail URLs follow the same section switch as their index page. Section pages carry the newest content date rather than "now" —
claiming the whole site changed on every crawl is a lie crawlers learn to ignore. `robots.txt`
refuses `/admin`, `/admin/`, `/preview`, `/api/` and `/search`, and refuses everything when the
site switch is NOINDEX.

### Redirects are a ledger, and the answer is a real 301

`redirect` stores `from_path`, `to_path`, `kind` (`PERMANENT` | `TEMPORARY`), a hit count and a
soft-delete flag. Rows are never edited away: the history of a URL is the point (§51). Renaming a
slug in the portal records the old path automatically, so a moved record keeps working without the
owner remembering to add a redirect. If a slug returns to an earlier name, the redirect away from
that now-current path is deactivated so the ledger cannot form a loop.

Paths are compared in one normalised form (`normalisePath` in `@portfolio/domain`): trimmed,
lower-cased, one leading slash, no trailing slash. `/Projects/My-Thing/` and `/projects/my-thing`
are the same URL, and the ledger stores one shape.

The redirect itself is served in two places. `middleware.ts` (Node runtime) resolves detail paths
such as `/projects/old-slug` or `/publications/old-paper` before Next.js routes them to the
dynamic page, and
`app/(public)/[...path]/route.ts` walks the ledger up to four hops for section and unknown paths.
Both answer `301` for `PERMANENT` and `302` for `TEMPORARY`. A page component cannot do this:
Next.js reserves `redirect()` and `permanentRedirect()` for framework navigations and emits
`307`/`308`, which is not the status the requirement names.

When no redirect matches, the catch-all answers 404 with a short branded document and `noindex`;
the React `not-found.tsx` still covers paths that reach a real route with a missing record.

### Everything degrades

`lib/public-discovery.ts` wraps every read in a fallback: a database outage hides search results
and tag chips and renders the honest "content unavailable" panel, but never takes a page down or
turns a redirect into a 500. This follows the loaders in 0007.

## Costs

- A redirect costs one indexed lookup per unknown path; the catch-all is dynamic by design.
- Search is English stemming over generated vectors. Adding another language means a second
  configuration and a migration, which is acceptable at launch (D3: English only).
- Taxonomy joins are duplicated per content type. A new content type adds a table and one line in
  the repository, and that is the trade for real foreign keys.
- `seo_record` is keyed by path, so renaming a slug orphans its record. The portal writes a
  redirect for the old path, and the record can be re-pointed by hand; automatic migration of SEO
  records on rename is deliberately not attempted.
