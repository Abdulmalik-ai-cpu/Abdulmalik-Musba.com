-- 0004_taxonomy: shared taxonomy owned by the content model (§18, §27).
-- Generic tags/categories/technologies are added by Sub-Master E; this migration establishes
-- the two vocabularies the foundation itself depends on.

create table research_area (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  display_order integer not null default 0,
  visibility visibility not null default 'PUBLIC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index research_area_slug_unique on research_area (slug) where deleted_at is null;
create unique index research_area_name_unique on research_area (lower(name)) where deleted_at is null;

create trigger research_area_set_updated_at
  before update on research_area
  for each row execute function set_updated_at();

create table skill_category (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index skill_category_slug_unique on skill_category (slug) where deleted_at is null;
create unique index skill_category_name_unique on skill_category (lower(name)) where deleted_at is null;

create trigger skill_category_set_updated_at
  before update on skill_category
  for each row execute function set_updated_at();
