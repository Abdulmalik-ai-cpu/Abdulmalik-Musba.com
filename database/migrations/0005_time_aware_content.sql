-- 0005_time_aware_content: the structured, time-aware core of the portfolio (§7, §9, §27).
--
-- Every table below carries the §7 time-aware contract:
--   start_date, end_date, is_current, status, display_order, visibility, is_featured, evidence_url
-- plus created_at/updated_at and soft deletion (§28, §86).
--
-- Invariants enforced for every record:
--   * a period may not end before it starts;
--   * a current record may not carry an end date;
--   * is_current is exactly equivalent to status = 'ONGOING' (no contradictory states).
--
-- Articles use the publishing lifecycle (§13) in the `status` column instead of record_status.

create table education (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references organization (id) on delete restrict,
  degree_name text not null check (length(btrim(degree_name)) > 0),
  field_of_study text,
  level education_level,
  thesis_title text,
  thesis_url text check (thesis_url is null or thesis_url ~ '^https?://[^[:space:]]+$'),
  grade text,
  description text,
  location_text text,
  start_date date not null,
  end_date date,
  is_current boolean not null default true,
  status record_status not null default 'ONGOING',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint education_period_valid check (end_date is null or end_date >= start_date),
  constraint education_current_open check (not is_current or end_date is null),
  constraint education_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create index education_public_listing_idx
  on education (is_featured desc, display_order, start_date desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger education_set_updated_at
  before update on education
  for each row execute function set_updated_at();

create table experience (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization (id) on delete restrict,
  role_title text not null check (length(btrim(role_title)) > 0),
  employment_type employment_type not null default 'OTHER',
  location_text text,
  description text,
  achievements text,
  start_date date not null,
  end_date date,
  is_current boolean not null default true,
  status record_status not null default 'ONGOING',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint experience_period_valid check (end_date is null or end_date >= start_date),
  constraint experience_current_open check (not is_current or end_date is null),
  constraint experience_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create index experience_public_listing_idx
  on experience (is_featured desc, display_order, start_date desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger experience_set_updated_at
  before update on experience
  for each row execute function set_updated_at();

create table research_project (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  summary text,
  description text,
  research_question text,
  methodology text,
  outcome text,
  organization_id uuid references organization (id) on delete set null,
  start_date date,
  end_date date,
  is_current boolean not null default true,
  status record_status not null default 'ONGOING',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint research_project_period_valid check (end_date is null or start_date is null or end_date >= start_date),
  constraint research_project_current_open check (not is_current or end_date is null),
  constraint research_project_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create unique index research_project_slug_unique on research_project (slug) where deleted_at is null;

create index research_project_public_listing_idx
  on research_project (is_featured desc, display_order, start_date desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger research_project_set_updated_at
  before update on research_project
  for each row execute function set_updated_at();

create table project (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  summary text,
  description text,
  role_title text,
  repository_url text check (repository_url is null or repository_url ~ '^https?://[^[:space:]]+$'),
  live_url text check (live_url is null or live_url ~ '^https?://[^[:space:]]+$'),
  outcome text,
  lessons_learned text,
  organization_id uuid references organization (id) on delete set null,
  start_date date,
  end_date date,
  is_current boolean not null default true,
  status record_status not null default 'ONGOING',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint project_period_valid check (end_date is null or start_date is null or end_date >= start_date),
  constraint project_current_open check (not is_current or end_date is null),
  constraint project_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create unique index project_slug_unique on project (slug) where deleted_at is null;

create index project_public_listing_idx
  on project (is_featured desc, display_order, start_date desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger project_set_updated_at
  before update on project
  for each row execute function set_updated_at();

create table publication (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  publication_type publication_type not null default 'OTHER',
  venue text,
  publisher text,
  doi text,
  abstract text,
  keywords text[] not null default '{}',
  authors text[] not null default '{}',
  citation_text text,
  external_url text check (external_url is null or external_url ~ '^https?://[^[:space:]]+$'),
  document_id uuid references document (id) on delete set null,
  start_date date not null,
  end_date date,
  is_current boolean not null default false,
  status record_status not null default 'COMPLETED',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint publication_period_valid check (end_date is null or end_date >= start_date),
  constraint publication_current_open check (not is_current or end_date is null),
  constraint publication_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create unique index publication_slug_unique on publication (slug) where deleted_at is null;
create unique index publication_doi_unique on publication (lower(doi))
  where doi is not null and deleted_at is null;

create index publication_public_listing_idx
  on publication (is_featured desc, display_order, start_date desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger publication_set_updated_at
  before update on publication
  for each row execute function set_updated_at();

create table skill (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  category_id uuid references skill_category (id) on delete set null,
  proficiency skill_proficiency not null default 'INTERMEDIATE',
  description text,
  years_used integer check (years_used is null or years_used >= 0),
  start_date date,
  end_date date,
  is_current boolean not null default true,
  status record_status not null default 'ONGOING',
  display_order integer not null default 0,
  visibility visibility not null default 'PUBLIC',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint skill_period_valid check (end_date is null or start_date is null or end_date >= start_date),
  constraint skill_current_open check (not is_current or end_date is null),
  constraint skill_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create unique index skill_name_unique on skill (lower(name)) where deleted_at is null;

create index skill_public_listing_idx
  on skill (category_id, display_order)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger skill_set_updated_at
  before update on skill
  for each row execute function set_updated_at();

-- Achievements carry awards at launch (D4); the `kind` column keeps awards distinguishable.
create table achievement (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  kind achievement_kind not null default 'AWARD',
  organization_id uuid references organization (id) on delete set null,
  description text,
  location_text text,
  start_date date not null,
  end_date date,
  is_current boolean not null default false,
  status record_status not null default 'COMPLETED',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint achievement_period_valid check (end_date is null or end_date >= start_date),
  constraint achievement_current_open check (not is_current or end_date is null),
  constraint achievement_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create index achievement_public_listing_idx
  on achievement (is_featured desc, display_order, start_date desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger achievement_set_updated_at
  before update on achievement
  for each row execute function set_updated_at();

create table article (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  excerpt text,
  content_md text not null default '',
  cover_media_id uuid references media_asset (id) on delete set null,
  author_person_id uuid references person (id) on delete set null,
  status article_status not null default 'DRAFT',
  published_at timestamptz,
  reading_minutes integer check (reading_minutes is null or reading_minutes >= 0),
  start_date date,
  end_date date,
  is_current boolean not null default false,
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint article_period_valid check (end_date is null or start_date is null or end_date >= start_date),
  constraint article_current_open check (not is_current or end_date is null),
  constraint article_scheduled_requires_time check (status <> 'SCHEDULED' or published_at is not null),
  constraint article_published_requires_time check (status <> 'PUBLISHED' or published_at is not null)
);

create unique index article_slug_unique on article (slug) where deleted_at is null;

-- Public listing requires PUBLISHED + PUBLIC + a publication moment in the past.
create index article_public_listing_idx
  on article (is_featured desc, published_at desc)
  where visibility = 'PUBLIC' and deleted_at is null and status = 'PUBLISHED';

create trigger article_set_updated_at
  before update on article
  for each row execute function set_updated_at();

-- Manual milestones for the personal timeline (§10). Education, experience, projects and
-- achievements are read from their own tables; this table only holds stand-alone entries.
create table timeline_entry (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  summary text,
  category text,
  organization_id uuid references organization (id) on delete set null,
  start_date date not null,
  end_date date,
  is_current boolean not null default false,
  status record_status not null default 'COMPLETED',
  display_order integer not null default 0,
  visibility visibility not null default 'PRIVATE',
  is_featured boolean not null default false,
  evidence_url text check (evidence_url is null or evidence_url ~ '^https?://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint timeline_entry_period_valid check (end_date is null or end_date >= start_date),
  constraint timeline_entry_current_open check (not is_current or end_date is null),
  constraint timeline_entry_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create index timeline_entry_public_listing_idx
  on timeline_entry (start_date desc, display_order)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger timeline_entry_set_updated_at
  before update on timeline_entry
  for each row execute function set_updated_at();
