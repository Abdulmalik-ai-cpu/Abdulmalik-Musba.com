-- 0002_media_documents: centralized media library and document register.
-- Master Prompt references: §7 (associated media), §15, §16, §28, §37.

create table media_asset (
  id uuid primary key default gen_random_uuid(),
  storage_bucket text not null check (length(btrim(storage_bucket)) > 0),
  storage_path text not null check (length(btrim(storage_path)) > 0),
  file_name text not null check (length(btrim(file_name)) > 0),
  mime_type text not null
    check (mime_type ~ '^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$'),
  byte_size bigint not null check (byte_size > 0),
  media_kind media_kind not null default 'IMAGE',
  alt_text text,
  caption text,
  description text,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[a-f0-9]{64}$'),
  visibility visibility not null default 'PRIVATE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint media_asset_storage_location_unique unique (storage_bucket, storage_path)
);

create index media_asset_public_idx on media_asset (media_kind, created_at desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger media_asset_set_updated_at
  before update on media_asset
  for each row execute function set_updated_at();

-- A document is a media asset with document semantics: one file, one document record (§16).
create table document (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  document_kind document_kind not null default 'OTHER',
  media_asset_id uuid not null references media_asset (id) on delete restrict,
  visibility document_visibility not null default 'PRIVATE',
  description text,
  issued_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint document_media_asset_unique unique (media_asset_id)
);

create index document_public_idx on document (document_kind, issued_on desc)
  where visibility = 'PUBLIC' and deleted_at is null;

create trigger document_set_updated_at
  before update on document
  for each row execute function set_updated_at();
