-- 0001_enumerations: shared value domains and helper functions.
-- Master Prompt references: §7 (long-life, time-aware model), §13 (publishing),
-- §16 (document visibility), §28 (database principles), §52 (public/private boundary).

-- Visibility of a record towards the public website (§52).
create type visibility as enum ('PUBLIC', 'UNLISTED', 'PRIVATE', 'ADMIN_ONLY');

-- Documents have no "unlisted" state: they are either published, private or admin-only (§16).
create type document_visibility as enum ('PUBLIC', 'PRIVATE', 'ADMIN_ONLY');

-- Lifecycle of a time-aware record (§7: current status / historical status).
create type record_status as enum (
  'PLANNED',
  'ONGOING',
  'COMPLETED',
  'PAUSED',
  'WITHDRAWN',
  'ARCHIVED'
);

-- Publishing lifecycle of articles (§13). Used as the `status` column of `article`.
create type article_status as enum (
  'DRAFT',
  'IN_REVIEW',
  'SCHEDULED',
  'PUBLISHED',
  'UNPUBLISHED',
  'ARCHIVED'
);

create type biography_kind as enum ('SHORT', 'LONG');

create type language_proficiency as enum (
  'NATIVE',
  'FLUENT',
  'PROFESSIONAL',
  'INTERMEDIATE',
  'BASIC'
);

create type organization_kind as enum (
  'UNIVERSITY',
  'EMPLOYER',
  'COMPANY',
  'RESEARCH_INSTITUTE',
  'NONPROFIT',
  'GOVERNMENT',
  'OTHER'
);

create type education_level as enum (
  'SECONDARY',
  'UNDERGRADUATE',
  'POSTGRADUATE',
  'DOCTORAL',
  'POSTDOCTORAL',
  'PROFESSIONAL',
  'OTHER'
);

create type employment_type as enum (
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'INTERNSHIP',
  'FREELANCE',
  'VOLUNTEER',
  'OTHER'
);

create type publication_type as enum (
  'JOURNAL_ARTICLE',
  'CONFERENCE_PAPER',
  'BOOK',
  'BOOK_CHAPTER',
  'PREPRINT',
  'TECHNICAL_REPORT',
  'THESIS',
  'POSTER',
  'DATASET',
  'OTHER'
);

create type skill_proficiency as enum ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT');

create type achievement_kind as enum ('AWARD', 'HONOR', 'RECOGNITION', 'MILESTONE', 'OTHER');

create type external_profile_kind as enum (
  'ORCID',
  'GOOGLE_SCHOLAR',
  'GITHUB',
  'LINKEDIN',
  'WEBSITE',
  'PERSONAL_DOMAIN',
  'REPOSITORY',
  'OTHER'
);

create type external_link_kind as enum (
  'REPOSITORY',
  'LIVE_SITE',
  'DOI',
  'VIDEO',
  'SLIDES',
  'DATASET',
  'ARTICLE',
  'PROFILE',
  'DOCUMENT',
  'OTHER'
);

create type media_kind as enum ('IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'ARCHIVE', 'OTHER');

create type media_role as enum ('COVER', 'GALLERY', 'ATTACHMENT', 'ICON');

create type document_kind as enum (
  'CV',
  'RESUME',
  'CERTIFICATE',
  'TRANSCRIPT',
  'PUBLICATION',
  'REPORT',
  'PRESENTATION',
  'OTHER'
);

-- Keeps updated_at truthful without relying on the application layer (§28 auditability).
create function set_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
