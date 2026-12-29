-- 0011_search_seo_taxonomy: the discovery layer (§17, §18, §26, §50, §51, §89, §90).
--
-- Three things live here:
--   1. A reusable taxonomy (categories, tags, topics, technologies, industries, content types)
--      that every content module shares instead of repeating its own vocabulary (§18).
--   2. A redirect ledger so a changed public URL keeps working with a 301 and keeps its history
--      (§50, §51).
--   3. Per-page SEO overrides plus a stored full-text index on the public content tables, so
--      search and metadata read one source (§17, §26, §89).
--
-- Research areas keep their own register (0004): they carry relationships and their own
-- page, and `research_area` predates this file. Everything generic lives in `taxonomy_term`.

create type taxonomy_kind as enum (
  'CATEGORY',
  'TAG',
  'TOPIC',
  'TECHNOLOGY',
  'INDUSTRY',
  'CONTENT_TYPE'
);

create type redirect_kind as enum ('PERMANENT', 'TEMPORARY');

-- ------------------------------------------------------------------------------- taxonomy (§18)

create table taxonomy_term (
  id uuid primary key default gen_random_uuid(),
  kind taxonomy_kind not null,
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  -- A child inherits its parent's kind: a tag under a topic is still a tag.
  parent_id uuid references taxonomy_term (id) on delete set null,
  display_order integer not null default 0,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint taxonomy_term_parent_not_self check (parent_id is null or parent_id <> id)
);

create unique index taxonomy_term_kind_slug_unique on taxonomy_term (kind, slug) where deleted_at is null;
create unique index taxonomy_term_kind_name_unique on taxonomy_term (kind, lower(name)) where deleted_at is null;
create index taxonomy_term_kind_idx on taxonomy_term (kind, display_order) where deleted_at is null;

create trigger taxonomy_term_set_updated_at
  before update on taxonomy_term
  for each row execute function set_updated_at();

comment on table taxonomy_term is
  'Reusable vocabulary for every module (§18). One row is a category, tag, topic, technology, industry or content type; the kind separates the vocabularies without duplicating the table.';

-- One join table per content type keeps foreign keys and cascade deletes real (§28) while the
-- vocabulary itself stays single-source (§18). A term cannot outlive its entity or vice versa.
create table project_taxonomy (
  project_id uuid not null references project (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (project_id, term_id)
);
create index project_taxonomy_term_idx on project_taxonomy (term_id);

create table publication_taxonomy (
  publication_id uuid not null references publication (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (publication_id, term_id)
);
create index publication_taxonomy_term_idx on publication_taxonomy (term_id);

create table article_taxonomy (
  article_id uuid not null references article (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (article_id, term_id)
);
create index article_taxonomy_term_idx on article_taxonomy (term_id);

create table research_project_taxonomy (
  research_project_id uuid not null references research_project (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (research_project_id, term_id)
);
create index research_project_taxonomy_term_idx on research_project_taxonomy (term_id);

create table experience_taxonomy (
  experience_id uuid not null references experience (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (experience_id, term_id)
);
create index experience_taxonomy_term_idx on experience_taxonomy (term_id);

create table education_taxonomy (
  education_id uuid not null references education (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (education_id, term_id)
);
create index education_taxonomy_term_idx on education_taxonomy (term_id);

create table achievement_taxonomy (
  achievement_id uuid not null references achievement (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (achievement_id, term_id)
);
create index achievement_taxonomy_term_idx on achievement_taxonomy (term_id);

create table skill_taxonomy (
  skill_id uuid not null references skill (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (skill_id, term_id)
);
create index skill_taxonomy_term_idx on skill_taxonomy (term_id);

create table page_taxonomy (
  page_id uuid not null references page (id) on delete cascade,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  primary key (page_id, term_id)
);
create index page_taxonomy_term_idx on page_taxonomy (term_id);

-- ------------------------------------------------------------------------ redirect ledger (§51)

create table redirect (
  id uuid primary key default gen_random_uuid(),
  -- Paths are stored normalised: leading slash, no trailing slash, lower-case.
  from_path text not null check (from_path ~ '^/[a-z0-9/_\-]*$' and from_path <> '/'),
  to_path text not null check (
    to_path in ('/') or to_path ~ '^/[a-z0-9/_\-]*$' or to_path ~ '^https?://[^[:space:]]+$'
  ),
  kind redirect_kind not null default 'PERMANENT',
  -- Why the URL moved; kept so the ledger reads as history rather than a list of strings.
  reason text,
  is_active boolean not null default true,
  hit_count bigint not null default 0 check (hit_count >= 0),
  last_hit_at timestamptz,
  created_by uuid references admin_user (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- A path cannot redirect to itself and cannot loop in one hop.
  constraint redirect_not_self check (from_path <> to_path)
);

create unique index redirect_from_path_unique on redirect (from_path) where deleted_at is null;
create index redirect_active_idx on redirect (from_path) where is_active and deleted_at is null;

create trigger redirect_set_updated_at
  before update on redirect
  for each row execute function set_updated_at();

comment on table redirect is
  'Permanent-link ledger (§51). A changed slug writes a row here, the public catch-all answers it with a 301, and hits are counted so the history stays auditable.';

-- Routing policy, not content: §50 lists /articles and /awards among its example URLs, while the
-- public site keeps the /writing and /achievements paths established in Group D (§50 also asks to
-- avoid restructuring). Permanent redirects satisfy both without moving a page.
insert into redirect (from_path, to_path, kind, reason) values
  ('/articles', '/writing', 'PERMANENT', 'Section 50 example URL maps to the established /writing index'),
  ('/awards', '/achievements', 'PERMANENT', 'D4 keeps awards inside Achievements');

-- ---------------------------------------------------------------------- SEO records (§26, §89)

create table seo_record (
  id uuid primary key default gen_random_uuid(),
  -- The public path this record overrides: a static route such as /about or a detail URL.
  path text not null check (path ~ '^/[a-z0-9/_\-]*$'),
  title text,
  description text,
  og_title text,
  og_description text,
  og_media_id uuid references media_asset (id) on delete set null,
  -- Absolute override for the canonical URL; empty means "this path on the site origin".
  canonical_override text check (
    canonical_override is null or canonical_override ~ '^https?://[^[:space:]]+$'
  ),
  -- Empty means "inherit the site setting"; the portal decides per page when it must (§89).
  robots_policy robots_policy,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index seo_record_path_unique on seo_record (path) where deleted_at is null;

create trigger seo_record_set_updated_at
  before update on seo_record
  for each row execute function set_updated_at();

comment on table seo_record is
  'Per-page metadata overrides (§26, §89). A missing row means the page renders its own title and description and inherits the site indexing policy — nothing is fabricated to fill the gap.';

-- ------------------------------------------------------------------- full-text search (§17)

-- A stored vector per public content table. `to_tsvector('english'::regconfig, ...)` is immutable, so the
-- column maintains itself on every write and the GIN index stays correct without a job.
-- Weight A is the title, B the summary-ish fields, C the body: ranking then prefers a title hit.

-- A stored vector must be built from immutable functions. Postgres marks array_to_string as
-- stable only because element output functions can vary by type; for text[] it is deterministic,
-- so this thin wrapper is a safe, explicit immutability assertion rather than a guess.
create function text_array_to_string(input text[]) returns text
  language sql immutable parallel safe
  as $$ select array_to_string(input, ' ') $$;

alter table project
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(summary, '') || ' ' || coalesce(role_title, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '') || ' ' || coalesce(outcome, '') || ' ' || coalesce(lessons_learned, '')), 'C')
  ) stored;
create index project_search_idx on project using gin (search_vector);

alter table publication
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(venue, '') || ' ' || coalesce(publisher, '') || ' ' || coalesce(doi, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(abstract, '') || ' ' || coalesce(citation_text, '') || ' ' || text_array_to_string(keywords) || ' ' || text_array_to_string(authors)), 'C')
  ) stored;
create index publication_search_idx on publication using gin (search_vector);

alter table article
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(excerpt, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(content_md, '')), 'C')
  ) stored;
create index article_search_idx on article using gin (search_vector);

alter table research_project
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(summary, '') || ' ' || coalesce(research_question, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '') || ' ' || coalesce(methodology, '') || ' ' || coalesce(outcome, '')), 'C')
  ) stored;
create index research_project_search_idx on research_project using gin (search_vector);

alter table experience
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(role_title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '') || ' ' || coalesce(achievements, '')), 'C')
  ) stored;
create index experience_search_idx on experience using gin (search_vector);

alter table education
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(degree_name, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(field_of_study, '') || ' ' || coalesce(thesis_title, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'C')
  ) stored;
create index education_search_idx on education using gin (search_vector);

alter table achievement
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'C')
  ) stored;
create index achievement_search_idx on achievement using gin (search_vector);

alter table skill
  add column search_vector tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(description, '')), 'C')
  ) stored;
create index skill_search_idx on skill using gin (search_vector);

comment on column project.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column publication.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column article.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column research_project.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column experience.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column education.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column achievement.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
comment on column skill.search_vector is 'Stored full-text index for public search (§17). Generated, never written by the CMS.';
