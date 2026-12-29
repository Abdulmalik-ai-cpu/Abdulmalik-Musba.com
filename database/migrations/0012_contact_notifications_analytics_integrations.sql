-- 0012_contact_notifications_analytics_integrations: contact inbox, notification deliveries,
-- first-party analytics and adapter-based integrations.
--
-- Master Prompt references: §30-§31 (external integrations), §42 (analytics), §43 (contact
-- management), §44 (notifications), §56 (webhooks), §111-§112 (privacy). Contact messages are
-- private data: only the Super Admin portal reads them, and no public API returns them.

create type contact_status as enum (
  'NEW', 'READ', 'IN_PROGRESS', 'RESPONDED', 'ARCHIVED', 'SPAM'
);

create type contact_attempt_outcome as enum (
  'ACCEPTED', 'RATE_LIMITED', 'HONEYPOT', 'TOO_FAST', 'TURNSTILE_FAILED', 'INVALID'
);

create type notification_kind as enum (
  'CONTACT_SUBMISSION', 'PUBLISHING_EVENT', 'SECURITY_ALERT',
  'INTEGRATION_FAILURE', 'BACKUP_STATUS', 'SYSTEM_HEALTH'
);

create type notification_channel as enum ('IN_APP', 'EMAIL', 'WEBHOOK');

create type delivery_status as enum ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

create type integration_kind as enum ('EMAIL', 'ANALYTICS', 'WEBHOOK');

create type integration_status as enum ('CONNECTED', 'DISCONNECTED', 'MISCONFIGURED', 'ERROR');

-- ------------------------------------------------------------------ contact inbox (§43, §112)

create table contact_message (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  email text not null check (
    email = lower(email)
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    and length(email) <= 320
  ),
  subject text not null check (length(btrim(subject)) between 1 and 200),
  message text not null check (length(btrim(message)) between 20 and 5000),
  status contact_status not null default 'NEW',
  -- Why a stored message was classified as spam; null for ordinary messages.
  spam_reason text,
  source_path text,
  -- Hashed request facts only; the raw IP address is never stored (§120, §112).
  ip_hash text,
  user_agent text check (user_agent is null or length(user_agent) <= 400),
  notification_sent_at timestamptz,
  responded_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contact_message_email_lower check (email = lower(email))
);

create index contact_message_status_idx on contact_message (status, created_at desc);
create index contact_message_created_idx on contact_message (created_at desc);

create trigger contact_message_set_updated_at
  before update on contact_message
  for each row execute function set_updated_at();

comment on table contact_message is
  'Private contact submission (§43). Read only by the Super Admin portal; public responses never return its contents.';

-- Every submission attempt, including rejected ones, supports the rate limit without filling
-- the inbox with bot traffic. Only a hashed IP identifier is kept (§112, §120).
create table contact_attempt (
  id bigserial primary key,
  ip_hash text not null,
  outcome contact_attempt_outcome not null,
  created_at timestamptz not null default now()
);

create index contact_attempt_ip_idx on contact_attempt (ip_hash, created_at desc);

-- --------------------------------------------------------------- notifications (§44, §56)

create table notification (
  id uuid primary key default gen_random_uuid(),
  kind notification_kind not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null check (length(btrim(body)) between 1 and 4000),
  entity_type text,
  entity_id text,
  is_read boolean not null default false,
  read_at timestamptz,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index notification_unread_idx on notification (is_read, created_at desc);
create index notification_created_idx on notification (created_at desc);

create table notification_delivery (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references notification (id) on delete cascade,
  channel notification_channel not null,
  provider text not null,
  status delivery_status not null default 'PENDING',
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, channel, provider)
);

create index notification_delivery_status_idx on notification_delivery (status, created_at desc);

create trigger notification_delivery_set_updated_at
  before update on notification_delivery
  for each row execute function set_updated_at();

-- Outgoing webhooks are queued so a failing endpoint can be retried without losing the event
-- (§56). The payload never includes credentials or private personal data.
create table webhook_delivery (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event ~ '^[a-z][a-z0-9_.-]{2,80}$'),
  endpoint text not null,
  payload jsonb not null,
  status delivery_status not null default 'PENDING',
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index webhook_delivery_due_idx on webhook_delivery (status, next_attempt_at);

create trigger webhook_delivery_set_updated_at
  before update on webhook_delivery
  for each row execute function set_updated_at();

-- --------------------------------------------------------------- integrations (§30, §31)

create table integration (
  id uuid primary key default gen_random_uuid(),
  kind integration_kind not null unique,
  provider text not null check (length(btrim(provider)) between 1 and 80),
  is_enabled boolean not null default false,
  status integration_status not null default 'DISCONNECTED',
  -- Non-secret settings only. API keys and webhook secrets stay in the environment (§36).
  config jsonb not null default '{}'::jsonb,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger integration_set_updated_at
  before update on integration
  for each row execute function set_updated_at();

comment on table integration is
  'Adapter switches (§30-§31). Secrets are environment-only; disabling a row stops that channel.';

insert into integration (kind, provider, is_enabled, status) values
  ('EMAIL', 'resend', false, 'DISCONNECTED'),
  ('ANALYTICS', 'first-party', false, 'DISCONNECTED'),
  ('WEBHOOK', 'http', false, 'DISCONNECTED');

-- --------------------------------------------------------------- first-party analytics (§42)

create table analytics_event (
  id bigserial primary key,
  kind text not null default 'PAGE_VIEW' check (kind in ('PAGE_VIEW')),
  path text not null check (
    path like '/%'
    and length(path) <= 500
    and path not like '/admin%'
    and path not like '/api/%'
    and path not like '/preview%'
  ),
  referrer_host text check (referrer_host is null or length(referrer_host) <= 255),
  -- HMAC of request facts for the day; no cookie and no raw address is stored (§42, §112).
  visitor_hash text not null check (length(visitor_hash) between 16 and 128),
  occurred_at timestamptz not null default now()
);

create index analytics_event_time_idx on analytics_event (occurred_at desc);
create index analytics_event_path_idx on analytics_event (path, occurred_at desc);
create index analytics_event_visitor_idx on analytics_event (visitor_hash, occurred_at desc);

comment on table analytics_event is
  'First-party page-view events (§42). Visitor hashes are daily HMACs, not cookies or IP addresses.';
