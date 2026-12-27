-- 0003_identity: the canonical personal identity (§8) and the organization register (§7).
-- Identity is stored exactly once and read by every surface; no component may hardcode it.

create table person (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) > 0),
  display_name text check (display_name is null or length(btrim(display_name)) > 0),
  professional_title text check (professional_title is null or length(btrim(professional_title)) > 0),
  short_intro text,
  profile_media_id uuid references media_asset (id) on delete set null,
  location_text text,
  nationality_text text,
  pronouns text,
  contact_email text check (
    contact_email is null
    or contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One portfolio, one owner (§94): a second identity row is rejected by the database.
create unique index person_singleton_idx on person ((true));

create trigger person_set_updated_at
  before update on person
  for each row execute function set_updated_at();

-- Biographies are versioned so a previous text is never lost (§88, §14).
create table person_biography (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person (id) on delete cascade,
  kind biography_kind not null,
  content_md text not null check (length(btrim(content_md)) > 0),
  version integer not null default 1 check (version >= 1),
  is_current boolean not null default true,
  change_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint person_biography_version_unique unique (person_id, kind, version)
);

create unique index person_biography_current_unique
  on person_biography (person_id, kind)
  where is_current;

create trigger person_biography_set_updated_at
  before update on person_biography
  for each row execute function set_updated_at();

create table person_language (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person (id) on delete cascade,
  language_code text not null
    check (language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  label text check (label is null or length(btrim(label)) > 0),
  proficiency language_proficiency not null default 'PROFESSIONAL',
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint person_language_code_unique unique (person_id, language_code)
);

create trigger person_language_set_updated_at
  before update on person_language
  for each row execute function set_updated_at();

-- External professional identities: ORCID, Google Scholar, GitHub, LinkedIn, personal domains (§8, §39).
create table external_profile (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person (id) on delete cascade,
  kind external_profile_kind not null,
  url text not null check (url ~ '^https?://[^[:space:]]+$'),
  label text,
  handle text,
  is_primary boolean not null default false,
  display_order integer not null default 0,
  visibility visibility not null default 'PUBLIC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint external_profile_url_unique unique (person_id, url)
);

create unique index external_profile_primary_unique
  on external_profile (person_id, kind)
  where is_primary;

create index external_profile_public_idx on external_profile (display_order, kind)
  where visibility = 'PUBLIC';

create trigger external_profile_set_updated_at
  before update on external_profile
  for each row execute function set_updated_at();

-- Canonical organization register. Education, experience, projects and achievements point here
-- instead of duplicating institution names (§19, §28).
create table organization (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind organization_kind not null default 'OTHER',
  url text check (url is null or url ~ '^https?://[^[:space:]]+$'),
  description text,
  location_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index organization_slug_unique on organization (slug) where deleted_at is null;
create unique index organization_name_unique on organization (lower(name)) where deleted_at is null;

create trigger organization_set_updated_at
  before update on organization
  for each row execute function set_updated_at();
