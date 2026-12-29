-- 0011: search, SEO, taxonomy and permanent URLs.
--
-- Master Prompt references: §17 (search), §18 (taxonomy), §26 (SEO), §50 (URLs),
-- §51 (permanent links), §89 (indexing control), §90 (social sharing).
--
-- Design notes:
--   * One generic taxonomy register. `research_area` and `skill_category` stay as the dedicated
--     registers introduced with the content model (0004); they are already reusable and are used
--     by the research and skills modules. The generic register covers categories, tags, topics,
--     technologies, industries and content types, so a tag is never defined twice.
--   * One generic assignment table keyed by the entity table name, matched to the `revision`
--     convention. This keeps taxonomy out of individual module tables.
--   * Search is a view, not an index table. The view applies the public gate (§52, §13) on every
--     read, so private or draft rows can never be returned even if a future write forgets to
--     refresh an index.
--   * Redirects are rows, not configuration. A changed slug inserts a row, and the admin area
--     keeps inactive rows so the redirect history survives (§51).

-- ------------------------------------------------------------------- taxonomy (§18)

create type taxonomy_vocabulary as enum (
  'CATEGORY',
  'TAG',
  'TOPIC',
  'TECHNOLOGY',
  'INDUSTRY',
  'CONTENT_TYPE'
);

create table taxonomy_term (
  id uuid primary key default gen_random_uuid(),
  vocabulary taxonomy_vocabulary not null,
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  display_order integer not null default 0,
  visibility visibility not null default 'PUBLIC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index taxonomy_term_slug_unique
  on taxonomy_term (vocabulary, slug) where deleted_at is null;
create unique index taxonomy_term_name_unique
  on taxonomy_term (vocabulary, lower(name)) where deleted_at is null;
create index taxonomy_term_vocabulary_idx
  on taxonomy_term (vocabulary, display_order, name) where deleted_at is null;

create trigger taxonomy_term_set_updated_at
  before update on taxonomy_term
  for each row execute function set_updated_at();

-- Entity type is the table name used by the CMS registry and the revision log. Entity ids are
-- not foreign keys because one table serves several owners; the service removes assignments when
-- a row is deleted outright, and soft-deleted rows keep their terms for restoration (§86).
create table content_taxonomy (
  entity_type text not null check (entity_type ~ '^[a-z_]{3,40}$'),
  entity_id uuid not null,
  term_id uuid not null references taxonomy_term (id) on delete cascade,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (entity_type, entity_id, term_id)
);

create index content_taxonomy_term_idx on content_taxonomy (term_id);

-- ------------------------------------------------------------------------ SEO (§26, §89)

-- Every publishable record can override its metadata; the URL stays derived from the slug so a
-- canonical address cannot drift away from the route that renders it.
do $$
declare
  target text;
begin
  foreach target in array array[
    'education', 'experience', 'role', 'research_project', 'project', 'publication',
    'skill', 'achievement', 'timeline_entry', 'article', 'page'
  ]
  loop
    execute format(
      'alter table %I
         add column seo_title text check (seo_title is null or length(seo_title) <= 200),
         add column seo_description text check (seo_description is null or length(seo_description) <= 400),
         add column robots_policy robots_policy not null default ''INDEX''',
      target
    );
  end loop;
end
$$;

-- ----------------------------------------------------------- permanent links (§50, §51)

create table redirect (
  id uuid primary key default gen_random_uuid(),
  from_path text not null check (from_path ~ '^/[A-Za-z0-9._~!$&''()*+,;=:@%/-]*$'),
  to_path text not null check (
    to_path ~ '^(/[A-Za-z0-9._~!$&''()*+,;=:@%/-]*|https?://[^[:space:]]+)$'
  ),
  status_code integer not null default 301 check (status_code = 301),
  note text check (note is null or length(note) <= 500),
  is_active boolean not null default true,
  created_by_user_id uuid references admin_user (id) on delete set null,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint redirect_not_self check (from_path <> to_path)
);

create unique index redirect_active_from_unique on redirect (from_path) where is_active;
create index redirect_active_idx on redirect (from_path) where is_active;

create trigger redirect_set_updated_at
  before update on redirect
  for each row execute function set_updated_at();

-- Route aliases that reconcile §50's examples with the routes Group D shipped. These are URL
-- configuration, not owner content: no owner fact is invented.
insert into redirect (from_path, to_path, note) values
  ('/articles', '/writing', 'Articles are published under /writing; /articles stays permanent.'),
  ('/awards', '/achievements', 'Achievements carry awards at launch (D4); /awards stays permanent.');

-- ------------------------------------------------------------- public search view (§17)

-- One row per discoverable public record. Every branch repeats the visibility, soft-delete and
-- publishing gates; the view is the only place public search reads from.
create view public_search_document as
select
  'project'::text as entity_type,
  p.id as entity_id,
  p.title,
  coalesce(p.summary, '') as summary,
  concat_ws(
    ' ', p.title, p.summary, p.description, p.role_title, p.outcome, p.lessons_learned, o.name,
    coalesce((
      select string_agg(t.name, ' ')
        from content_taxonomy ct
        join taxonomy_term t on t.id = ct.term_id
       where ct.entity_type = 'project' and ct.entity_id = p.id
         and t.visibility = 'PUBLIC' and t.deleted_at is null
    ), '')
  ) as body,
  '/projects/' || p.slug as url,
  'PROJECTS'::site_section as section,
  coalesce(p.published_at, p.start_date::timestamptz) as published_at,
  p.updated_at
from project p
left join organization o on o.id = p.organization_id and o.deleted_at is null
where p.visibility = 'PUBLIC' and p.deleted_at is null
  and (p.publish_state = 'PUBLISHED' or (p.publish_state = 'SCHEDULED' and p.scheduled_for <= now()))

union all
select
  'research_project',
  r.id,
  r.title,
  coalesce(r.summary, ''),
  concat_ws(
    ' ', r.title, r.summary, r.description, r.research_question, r.methodology, r.outcome, o.name,
    coalesce((
      select string_agg(ra.name, ' ')
        from research_project_area rpa
        join research_area ra on ra.id = rpa.research_area_id
       where rpa.research_project_id = r.id
         and ra.visibility = 'PUBLIC' and ra.deleted_at is null
    ), ''),
    coalesce((
      select string_agg(t.name, ' ')
        from content_taxonomy ct
        join taxonomy_term t on t.id = ct.term_id
       where ct.entity_type = 'research_project' and ct.entity_id = r.id
         and t.visibility = 'PUBLIC' and t.deleted_at is null
    ), '')
  ),
  '/research/' || r.slug,
  'RESEARCH'::site_section,
  coalesce(r.published_at, r.start_date::timestamptz),
  r.updated_at
from research_project r
left join organization o on o.id = r.organization_id and o.deleted_at is null
where r.visibility = 'PUBLIC' and r.deleted_at is null
  and (r.publish_state = 'PUBLISHED' or (r.publish_state = 'SCHEDULED' and r.scheduled_for <= now()))

union all
select
  'publication',
  p.id,
  p.title,
  coalesce(p.venue, p.publisher, ''),
  concat_ws(
    ' ', p.title, p.abstract, p.venue, p.publisher, p.doi, p.citation_text,
    array_to_string(p.authors, ' '), array_to_string(p.keywords, ' '),
    coalesce((
      select string_agg(t.name, ' ')
        from content_taxonomy ct
        join taxonomy_term t on t.id = ct.term_id
       where ct.entity_type = 'publication' and ct.entity_id = p.id
         and t.visibility = 'PUBLIC' and t.deleted_at is null
    ), '')
  ),
  '/publications/' || p.slug,
  'PUBLICATIONS'::site_section,
  coalesce(p.published_at, p.start_date::timestamptz),
  p.updated_at
from publication p
where p.visibility = 'PUBLIC' and p.deleted_at is null
  and (p.publish_state = 'PUBLISHED' or (p.publish_state = 'SCHEDULED' and p.scheduled_for <= now()))

union all
select
  'article',
  a.id,
  a.title,
  coalesce(a.excerpt, ''),
  concat_ws(
    ' ', a.title, a.excerpt, a.content_md,
    coalesce((
      select string_agg(t.name, ' ')
        from content_taxonomy ct
        join taxonomy_term t on t.id = ct.term_id
       where ct.entity_type = 'article' and ct.entity_id = a.id
         and t.visibility = 'PUBLIC' and t.deleted_at is null
    ), '')
  ),
  '/writing/' || a.slug,
  'ARTICLES'::site_section,
  a.published_at,
  a.updated_at
from article a
where a.visibility = 'PUBLIC' and a.deleted_at is null
  and (a.publish_state = 'PUBLISHED' or (a.publish_state = 'SCHEDULED' and a.scheduled_for <= now()))
  and (a.published_at is null or a.published_at <= now())

union all
select
  'education',
  e.id,
  e.degree_name,
  coalesce(e.field_of_study, ''),
  concat_ws(' ', e.degree_name, e.field_of_study, e.thesis_title, e.description, e.grade,
            e.location_text, o.name),
  '/education#education-' || e.id,
  'EDUCATION'::site_section,
  coalesce(e.published_at, e.start_date::timestamptz),
  e.updated_at
from education e
join organization o on o.id = e.institution_id and o.deleted_at is null
where e.visibility = 'PUBLIC' and e.deleted_at is null
  and (e.publish_state = 'PUBLISHED' or (e.publish_state = 'SCHEDULED' and e.scheduled_for <= now()))

union all
select
  'experience',
  x.id,
  coalesce(r.title, x.role_title),
  coalesce(o.name, ''),
  concat_ws(' ', coalesce(r.title, x.role_title), x.description, x.achievements, o.name,
            x.location_text),
  '/experience#experience-' || x.id,
  'EXPERIENCE'::site_section,
  coalesce(x.published_at, x.start_date::timestamptz),
  x.updated_at
from experience x
join organization o on o.id = x.organization_id and o.deleted_at is null
left join role r on r.id = x.role_id
where x.visibility = 'PUBLIC' and x.deleted_at is null
  and (x.publish_state = 'PUBLISHED' or (x.publish_state = 'SCHEDULED' and x.scheduled_for <= now()))

union all
select
  'achievement',
  a.id,
  a.title,
  coalesce(a.description, ''),
  concat_ws(' ', a.title, a.description, a.location_text, o.name),
  '/achievements#achievement-' || a.id,
  'ACHIEVEMENTS'::site_section,
  coalesce(a.published_at, a.start_date::timestamptz),
  a.updated_at
from achievement a
left join organization o on o.id = a.organization_id and o.deleted_at is null
where a.visibility = 'PUBLIC' and a.deleted_at is null
  and (a.publish_state = 'PUBLISHED' or (a.publish_state = 'SCHEDULED' and a.scheduled_for <= now()))

union all
select
  'skill',
  s.id,
  s.name,
  coalesce(c.name, ''),
  concat_ws(' ', s.name, s.description, c.name,
    coalesce((
      select string_agg(t.name, ' ')
        from content_taxonomy ct
        join taxonomy_term t on t.id = ct.term_id
       where ct.entity_type = 'skill' and ct.entity_id = s.id
         and t.visibility = 'PUBLIC' and t.deleted_at is null
    ), '')
  ),
  '/skills#skill-' || s.id,
  'SKILLS'::site_section,
  coalesce(s.published_at, s.start_date::timestamptz),
  s.updated_at
from skill s
left join skill_category c on c.id = s.category_id and c.deleted_at is null
where s.visibility = 'PUBLIC' and s.deleted_at is null
  and (s.publish_state = 'PUBLISHED' or (s.publish_state = 'SCHEDULED' and s.scheduled_for <= now()))

union all
select
  'timeline_entry',
  t.id,
  t.title,
  coalesce(t.summary, ''),
  concat_ws(' ', t.title, t.summary, t.category, o.name),
  '/timeline',
  'TIMELINE'::site_section,
  coalesce(t.published_at, t.start_date::timestamptz),
  t.updated_at
from timeline_entry t
left join organization o on o.id = t.organization_id and o.deleted_at is null
where t.visibility = 'PUBLIC' and t.deleted_at is null
  and (t.publish_state = 'PUBLISHED' or (t.publish_state = 'SCHEDULED' and t.scheduled_for <= now()))

union all
select
  'page',
  p.id,
  p.title,
  coalesce(p.summary, ''),
  concat_ws(' ', p.title, p.summary, p.hero_heading, p.hero_subheading,
    coalesce((
      select string_agg(concat_ws(' ', ps.heading, ps.body_md), ' ')
        from page_section ps
       where ps.page_id = p.id and ps.is_visible
    ), '')
  ),
  case when p.kind = 'ABOUT' then '/about' else '/pages/' || p.slug end,
  null::site_section,
  p.published_at,
  p.updated_at
from page p
where p.deleted_at is null and p.kind in ('ABOUT', 'CUSTOM')
  and (p.publish_state = 'PUBLISHED' or (p.publish_state = 'SCHEDULED' and p.scheduled_for <= now()));
