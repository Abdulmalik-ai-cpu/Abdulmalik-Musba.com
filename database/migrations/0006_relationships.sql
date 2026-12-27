-- 0006_relationships: the relationship graph (§19) and generic media/external links (§7, §39).
--
-- Join tables are explicit and typed so the public website can generate related-content
-- sections from real relationships instead of duplicated prose.
--
-- external_link and media_link use an "exclusive arc": one nullable foreign key per owner table
-- plus a check that exactly one is set. This keeps referential integrity (no polymorphic ids)
-- while avoiding a separate link table per entity type.

create table research_project_area (
  research_project_id uuid not null references research_project (id) on delete cascade,
  research_area_id uuid not null references research_area (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (research_project_id, research_area_id)
);

create index research_project_area_area_idx on research_project_area (research_area_id);

create table project_research (
  project_id uuid not null references project (id) on delete cascade,
  research_project_id uuid not null references research_project (id) on delete cascade,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (project_id, research_project_id)
);

create index project_research_research_idx on project_research (research_project_id);

create table project_publication (
  project_id uuid not null references project (id) on delete cascade,
  publication_id uuid not null references publication (id) on delete cascade,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (project_id, publication_id)
);

create index project_publication_publication_idx on project_publication (publication_id);

create table experience_project (
  experience_id uuid not null references experience (id) on delete cascade,
  project_id uuid not null references project (id) on delete cascade,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (experience_id, project_id)
);

create index experience_project_project_idx on experience_project (project_id);

create table project_skill (
  project_id uuid not null references project (id) on delete cascade,
  skill_id uuid not null references skill (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, skill_id)
);

create index project_skill_skill_idx on project_skill (skill_id);

create table publication_research (
  publication_id uuid not null references publication (id) on delete cascade,
  research_project_id uuid not null references research_project (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (publication_id, research_project_id)
);

create index publication_research_research_idx on publication_research (research_project_id);

create table achievement_project (
  achievement_id uuid not null references achievement (id) on delete cascade,
  project_id uuid not null references project (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (achievement_id, project_id)
);

create index achievement_project_project_idx on achievement_project (project_id);

-- External references attached to a single owner record (§39 data provenance).
create table external_link (
  id uuid primary key default gen_random_uuid(),
  url text not null check (url ~ '^https?://[^[:space:]]+$'),
  kind external_link_kind not null default 'OTHER',
  label text,
  display_order integer not null default 0,
  person_id uuid references person (id) on delete cascade,
  organization_id uuid references organization (id) on delete cascade,
  education_id uuid references education (id) on delete cascade,
  experience_id uuid references experience (id) on delete cascade,
  research_project_id uuid references research_project (id) on delete cascade,
  project_id uuid references project (id) on delete cascade,
  publication_id uuid references publication (id) on delete cascade,
  achievement_id uuid references achievement (id) on delete cascade,
  article_id uuid references article (id) on delete cascade,
  skill_id uuid references skill (id) on delete cascade,
  timeline_entry_id uuid references timeline_entry (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint external_link_single_owner check (
    num_nonnulls(
      person_id, organization_id, education_id, experience_id, research_project_id,
      project_id, publication_id, achievement_id, article_id, skill_id, timeline_entry_id
    ) = 1
  )
);

create index external_link_project_idx on external_link (project_id) where project_id is not null;
create index external_link_publication_idx on external_link (publication_id) where publication_id is not null;
create index external_link_person_idx on external_link (person_id) where person_id is not null;

create trigger external_link_set_updated_at
  before update on external_link
  for each row execute function set_updated_at();

-- Media attached to a single owner record with an explicit role (cover, gallery, attachment).
create table media_link (
  id uuid primary key default gen_random_uuid(),
  media_asset_id uuid not null references media_asset (id) on delete cascade,
  role media_role not null default 'GALLERY',
  display_order integer not null default 0,
  person_id uuid references person (id) on delete cascade,
  organization_id uuid references organization (id) on delete cascade,
  education_id uuid references education (id) on delete cascade,
  experience_id uuid references experience (id) on delete cascade,
  research_project_id uuid references research_project (id) on delete cascade,
  project_id uuid references project (id) on delete cascade,
  publication_id uuid references publication (id) on delete cascade,
  achievement_id uuid references achievement (id) on delete cascade,
  article_id uuid references article (id) on delete cascade,
  skill_id uuid references skill (id) on delete cascade,
  timeline_entry_id uuid references timeline_entry (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint media_link_single_owner check (
    num_nonnulls(
      person_id, organization_id, education_id, experience_id, research_project_id,
      project_id, publication_id, achievement_id, article_id, skill_id, timeline_entry_id
    ) = 1
  )
);

create unique index media_link_person_unique on media_link (person_id, media_asset_id) where person_id is not null;
create unique index media_link_organization_unique on media_link (organization_id, media_asset_id) where organization_id is not null;
create unique index media_link_education_unique on media_link (education_id, media_asset_id) where education_id is not null;
create unique index media_link_experience_unique on media_link (experience_id, media_asset_id) where experience_id is not null;
create unique index media_link_research_unique on media_link (research_project_id, media_asset_id) where research_project_id is not null;
create unique index media_link_project_unique on media_link (project_id, media_asset_id) where project_id is not null;
create unique index media_link_publication_unique on media_link (publication_id, media_asset_id) where publication_id is not null;
create unique index media_link_achievement_unique on media_link (achievement_id, media_asset_id) where achievement_id is not null;
create unique index media_link_article_unique on media_link (article_id, media_asset_id) where article_id is not null;
create unique index media_link_skill_unique on media_link (skill_id, media_asset_id) where skill_id is not null;
create unique index media_link_timeline_unique on media_link (timeline_entry_id, media_asset_id) where timeline_entry_id is not null;

create index media_link_project_idx on media_link (project_id, role, display_order) where project_id is not null;
create index media_link_article_idx on media_link (article_id, role, display_order) where article_id is not null;
create index media_link_publication_idx on media_link (publication_id, role, display_order) where publication_id is not null;
