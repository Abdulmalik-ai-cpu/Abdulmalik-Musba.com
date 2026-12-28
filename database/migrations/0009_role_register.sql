-- 0009: the Role register (§7, §19).
--
-- An experience row records a stint: employer, employment type, what was done. A role records
-- the position that stint filled - "Lecturer in Computer Science" - which can outlive one
-- contract and be shared by several stints. The register carries the §7 field set, its own media
-- and external links, and an optional home organization.

create table role (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  organization_id uuid references organization (id) on delete restrict,
  description text,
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
  constraint role_period_valid check (end_date is null or end_date >= start_date),
  constraint role_current_open check (not is_current or end_date is null),
  constraint role_status_current_consistent check ((status = 'ONGOING') = is_current)
);

create index role_listing_idx on role (visibility, display_order) where deleted_at is null;
create index role_organization_idx on role (organization_id) where organization_id is not null;

-- One title per organization among live rows: two stints with the same title link the same role
-- instead of duplicating it. Rows without a home organization compare against a nil uuid so the
-- uniqueness also holds when organization_id is null.
create unique index role_title_unique on role (
  lower(btrim(title)),
  coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
) where deleted_at is null;

-- A stint either names its own title or points at a registered role - never both, never neither,
-- so the display title has exactly one source.
alter table experience
  add column role_id uuid references role (id) on delete restrict,
  alter column role_title drop not null,
  add constraint experience_title_source check (num_nonnulls(role_id, role_title) = 1);

create index experience_role_idx on experience (role_id) where role_id is not null;

-- Roles take part in the §19 media and external-link graph like every other content record.
alter table external_link add column role_id uuid references role (id) on delete cascade;
alter table external_link drop constraint external_link_single_owner;
alter table external_link add constraint external_link_single_owner check (
  num_nonnulls(
    person_id, organization_id, education_id, experience_id, research_project_id,
    project_id, publication_id, achievement_id, article_id, skill_id, timeline_entry_id, role_id
  ) = 1
);
create index external_link_role_idx on external_link (role_id) where role_id is not null;

alter table media_link add column role_id uuid references role (id) on delete cascade;
alter table media_link drop constraint media_link_single_owner;
alter table media_link add constraint media_link_single_owner check (
  num_nonnulls(
    person_id, organization_id, education_id, experience_id, research_project_id,
    project_id, publication_id, achievement_id, article_id, skill_id, timeline_entry_id, role_id
  ) = 1
);
create unique index media_link_role_unique on media_link (role_id, media_asset_id) where role_id is not null;
