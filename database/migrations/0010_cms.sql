-- 0010: the CMS - one publishing lifecycle, revision history, pages, navigation and settings.
--
-- §13 asks for an explicit publishing lifecycle and §86 for archiving that is not deletion, on
-- every content entity. Rather than a second mechanism beside `visibility`, the lifecycle lives
-- in one column per table: `visibility` answers "who may see it", `publish_state` answers "is it
-- out". Both are required for a public read.
--
-- Articles already had `article_status`; it is replaced by the shared state so the platform has
-- one publishing model instead of two.

create type publish_state as enum (
  'DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'
);
create type revision_action as enum (
  'CREATED', 'UPDATED', 'PUBLISHED', 'UNPUBLISHED', 'SCHEDULED', 'ARCHIVED',
  'RESTORED', 'DUPLICATED', 'DELETED', 'AUTO_PUBLISHED'
);
create type page_kind as enum ('HOME', 'ABOUT', 'CUSTOM');
create type page_section_kind as enum (
  'HERO', 'INTRODUCTION', 'BIOGRAPHY', 'FEATURED_PROJECTS', 'FEATURED_RESEARCH',
  'SELECTED_PUBLICATIONS', 'EXPERIENCE', 'EDUCATION', 'SKILLS', 'ACHIEVEMENTS',
  'ARTICLES', 'TIMELINE', 'CONTACT_CTA', 'CUSTOM'
);
create type navigation_menu as enum (
  'PRIMARY', 'FOOTER_QUICK', 'FOOTER_LEGAL', 'FOOTER_CONTACT', 'FOOTER_SOCIAL'
);
create type site_section as enum (
  'PROJECTS', 'RESEARCH', 'PUBLICATIONS', 'ARTICLES', 'SKILLS', 'EDUCATION',
  'EXPERIENCE', 'ACHIEVEMENTS', 'TIMELINE', 'CONTACT', 'SEARCH'
);
create type robots_policy as enum ('INDEX', 'NOINDEX');

-- ---------------------------------------------------------------- publishing lifecycle (§13)

do $$
declare
  target text;
begin
  foreach target in array array[
    'education', 'experience', 'role', 'research_project', 'project', 'publication',
    'skill', 'achievement', 'timeline_entry'
  ]
  loop
    execute format(
      'alter table %I
         add column publish_state publish_state not null default %L,
         add column scheduled_for timestamptz,
         add column published_at timestamptz,
         add constraint %I check (publish_state <> ''SCHEDULED'' or scheduled_for is not null),
         add constraint %I check (publish_state <> ''PUBLISHED'' or published_at is not null)',
      target, 'DRAFT', target || '_schedule_requires_time', target || '_published_requires_time'
    );

    -- Existing rows: what was public stays public, everything else starts as a draft.
    execute format(
      'update %I set
         publish_state = case
           when visibility = ''PUBLIC'' then ''PUBLISHED''::publish_state
           when visibility = ''UNLISTED'' then ''UNPUBLISHED''::publish_state
           else ''DRAFT''::publish_state
         end,
         published_at = case when visibility = ''PUBLIC'' then updated_at else null end',
      target
    );

    execute format(
      'create index %I on %I (publish_state, scheduled_for) where deleted_at is null',
      target || '_publish_state_idx', target
    );
  end loop;
end
$$;

-- Articles: move `status` into the shared lifecycle, then remove the separate one.
alter table article
  add column publish_state publish_state not null default 'DRAFT',
  add column scheduled_for timestamptz;

update article set
  publish_state = case status
    when 'DRAFT' then 'DRAFT'::publish_state
    when 'IN_REVIEW' then 'IN_REVIEW'::publish_state
    when 'SCHEDULED' then 'SCHEDULED'::publish_state
    when 'PUBLISHED' then 'PUBLISHED'::publish_state
    when 'ARCHIVED' then 'ARCHIVED'::publish_state
  end,
  scheduled_for = case when status = 'SCHEDULED' then published_at else null end,
  published_at = case when status = 'PUBLISHED' then published_at else null end;

drop index article_public_listing_idx;

alter table article
  drop constraint article_scheduled_requires_time,
  drop constraint article_published_requires_time,
  drop column status,
  add constraint article_schedule_requires_time check (publish_state <> 'SCHEDULED' or scheduled_for is not null),
  add constraint article_published_requires_time check (publish_state <> 'PUBLISHED' or published_at is not null);

create index article_public_listing_idx
  on article (is_featured desc, published_at desc)
  where visibility = 'PUBLIC' and deleted_at is null and publish_state = 'PUBLISHED';
create index article_publish_state_idx on article (publish_state, scheduled_for) where deleted_at is null;

drop type article_status;

-- ---------------------------------------------------------------------- revision history (§14)

create table revision (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type ~ '^[a-z_]{3,40}$'),
  entity_id uuid not null,
  version integer not null check (version >= 1),
  action revision_action not null,
  summary text check (summary is null or length(summary) <= 2000),
  publish_state text,
  snapshot jsonb not null,
  editor_user_id uuid references admin_user (id) on delete set null,
  editor_email text,
  created_at timestamptz not null default now(),
  constraint revision_version_unique unique (entity_type, entity_id, version)
);

create index revision_entity_idx on revision (entity_type, entity_id, version desc);
create index revision_recent_idx on revision (created_at desc);

-- ---------------------------------------------------------------------------- pages (§21, §108)

create table page (
  id uuid primary key default gen_random_uuid(),
  kind page_kind not null default 'CUSTOM',
  title text not null check (length(btrim(title)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  summary text,
  hero_heading text,
  hero_subheading text,
  hero_media_id uuid references media_asset (id) on delete set null,
  hero_cta_label text,
  hero_cta_destination text check (
    hero_cta_destination is null
    or hero_cta_destination ~ '^(/[A-Za-z0-9._~!$&''()*+,;=:@%/-]*|https?://[^[:space:]]+)$'
  ),
  publish_state publish_state not null default 'DRAFT',
  scheduled_for timestamptz,
  published_at timestamptz,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint page_schedule_requires_time check (publish_state <> 'SCHEDULED' or scheduled_for is not null),
  constraint page_published_requires_time check (publish_state <> 'PUBLISHED' or published_at is not null)
);

create unique index page_slug_unique on page (slug) where deleted_at is null;
create unique index page_kind_unique on page (kind) where kind <> 'CUSTOM' and deleted_at is null;
create index page_public_idx on page (display_order) where publish_state = 'PUBLISHED' and deleted_at is null;

create table page_section (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references page (id) on delete cascade,
  kind page_section_kind not null,
  heading text,
  body_md text,
  media_id uuid references media_asset (id) on delete set null,
  cta_label text,
  cta_destination text check (
    cta_destination is null
    or cta_destination ~ '^(/[A-Za-z0-9._~!$&''()*+,;=:@%/-]*|https?://[^[:space:]]+)$'
  ),
  limit_count integer check (limit_count is null or (limit_count >= 1 and limit_count <= 24)),
  is_visible boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index page_section_page_idx on page_section (page_id, display_order);

-- ----------------------------------------------------------------------- navigation (§109, §110)

create table navigation_item (
  id uuid primary key default gen_random_uuid(),
  menu navigation_menu not null,
  label text not null check (length(btrim(label)) > 0 and length(label) <= 80),
  destination text not null,
  is_external boolean not null default false,
  is_visible boolean not null default true,
  opens_in_new_tab boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint navigation_destination_kind check (
    (is_external and destination ~ '^https?://[^[:space:]]+$')
    or (not is_external and destination ~ '^/[A-Za-z0-9._~!$&''()*+,;=:@%/-]*$')
  )
);

create index navigation_menu_idx on navigation_item (menu, display_order) where deleted_at is null;

-- ------------------------------------------------------------- site settings and section flags

create table site_setting (
  id boolean primary key default true check (id),
  site_name text check (site_name is null or length(btrim(site_name)) > 0),
  tagline text,
  description text,
  contact_email text check (
    contact_email is null
    or contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  logo_media_id uuid references media_asset (id) on delete set null,
  favicon_media_id uuid references media_asset (id) on delete set null,
  share_media_id uuid references media_asset (id) on delete set null,
  copyright_text text,
  footer_note text,
  robots_policy robots_policy not null default 'INDEX',
  maintenance_mode boolean not null default false,
  maintenance_message text,
  theme_accent text check (theme_accent is null or theme_accent ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);

insert into site_setting (id) values (true);

create table section_setting (
  section site_section primary key,
  is_enabled boolean not null default true,
  display_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Configuration, not content: every section exists and can be switched off (§107).
insert into section_setting (section, is_enabled, display_order) values
  ('PROJECTS', true, 10),
  ('RESEARCH', true, 20),
  ('PUBLICATIONS', true, 30),
  ('ARTICLES', true, 40),
  ('SKILLS', true, 50),
  ('EDUCATION', true, 60),
  ('EXPERIENCE', true, 70),
  ('ACHIEVEMENTS', true, 80),
  ('TIMELINE', true, 90),
  ('CONTACT', true, 100),
  ('SEARCH', true, 110);

create trigger site_setting_set_updated_at
  before update on site_setting
  for each row execute function set_updated_at();

create trigger page_set_updated_at
  before update on page
  for each row execute function set_updated_at();

create trigger page_section_set_updated_at
  before update on page_section
  for each row execute function set_updated_at();

create trigger navigation_item_set_updated_at
  before update on navigation_item
  for each row execute function set_updated_at();

-- ------------------------------------------------------------------ media library metadata (§15)

alter table media_asset
  add column title text check (title is null or length(btrim(title)) > 0);
create index media_asset_library_idx on media_asset (media_kind, created_at desc) where deleted_at is null;
