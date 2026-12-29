-- 0013_operations.sql
-- Operational records (§46, §67): server errors are kept as small, private rows so the owner can
-- tell whether the application is healthy without a third-party monitoring dependency.

create table error_event (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  source text not null check (source in ('server', 'api', 'page')),
  route text,
  method text,
  status_code integer,
  error_name text not null,
  message text not null,
  digest text not null,
  request_id text,
  created_at timestamptz not null default now()
);

create index error_event_occurred_at_idx on error_event (occurred_at desc);
create index error_event_digest_idx on error_event (digest, occurred_at desc);

comment on table error_event is
  'Private operational errors. No request body, query string, credentials or stack trace is stored.';
