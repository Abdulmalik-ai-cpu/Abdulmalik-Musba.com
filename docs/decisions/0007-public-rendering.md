# 0007 — Public website rendering, content reads and empty states

Status: accepted.

## Context

Group D turns the public area into a real site: identity, education, experience, research,
projects, publications, skills, achievements, articles, timeline, a managed pages route and a
contact page. Every page must present published content only (§20, §23), keep a single h1 (§25),
survive an empty or unreachable database, and stay honest — no placeholder entries (§130).

The CMS already owns the content: `publish_state`/`scheduled_for` gate publication, `visibility`
gates audience, and `deleted_at` gates deletion. The question this record answers is how the
public layer reads and renders that content without becoming a second source of truth.

## Decisions

### Server components read repositories directly

Each public page is a server component that calls one loader from `apps/web/src/lib/public-*.ts`,
which calls `@portfolio/database` repositories. There is no public JSON API in between: a fetch to
our own routes would add latency and a second authorization surface for no benefit (§29, §93).
Repositories already filter visibility, soft deletion and the publishing gate, so the rule stays
in one place. `/api/health` remains the only public endpoint, because monitoring needs one.

Loaders return a discriminated result — `ready`, `unavailable` or `not-configured` — instead of
throwing. A database outage renders the honest "content unavailable" panel with a 200-level page
shell rather than a 500, and an owner who has not written a record yet sees an empty state that
says so. Nothing is invented to fill the space (§130, §131).

### Markdown is rendered by a small local renderer, not a dependency

`apps/web/src/lib/markdown.ts` handles the subset the owner actually writes in the CMS:
paragraphs, headings, lists, block quotes, fenced code, rules, emphasis, inline code and links.
Everything is HTML-escaped before any tag is emitted, so stored text cannot inject markup, and
links are restricted to `http(s)`, `mailto:`, site paths and anchors. Anything outside the subset
renders as text instead of disappearing. A full CommonMark library would be more complete than the
content needs and would widen the sanitising surface.

Biographies (`person_biography.content_md`) are markdown, so both the hero introduction and the
About page render them through that renderer — never as a bare string.

### Design tokens and one stylesheet per area

`globals.css` holds the §24 palette, spacing, type scale and focus ring; `public.css` composes the
public components from those tokens. Components never carry raw hex values, so a palette change is
one edit. The admin area keeps its own styles inside the portal.

### Dates are formatted at the edge, in one place

`formatPeriod`, `formatMonthYear` and `formatDate` in `@portfolio/utilities` turn ISO calendar
dates and instants into "Mar 2024", "1 Feb 2025" and "Mar 2024 – Present". UTC is pinned so a
server in another timezone cannot shift a date by a day, and a malformed value passes through
untouched rather than rendering `Invalid Date`.

### The public shell fails soft

`loadNavigation` and the section registry fall back to empty menus and defaults when a settings
row is missing or the database is down. A broken footer must not blank the whole site, and a
section switched off in the CMS must serve 404 from its route rather than a link that lies (§109).

## Consequences

- The public area has no caching layer of its own; Next.js rendering rules apply. Adding a cache
  key later means touching the loaders, which is why they are the only place that reads.
- The markdown subset is a product limit: tables and embedded HTML in a body render literally.
  Widening it is a deliberate change to `markdown.ts` plus its tests, not an accident.
- Empty states are part of the interface, not a bug: they are what the owner sees before content
  exists, and they must keep telling the truth.
