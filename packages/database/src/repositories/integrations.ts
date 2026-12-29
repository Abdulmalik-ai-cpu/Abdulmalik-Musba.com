import type {
  DeliveryStatus,
  IntegrationKind,
  IntegrationStatus,
} from '@portfolio/domain';
import type { SqlExecutor } from '../sql';

/**
 * Integration switches and first-party analytics (§30-§31, §42, §56). Adapter calls happen in
 * the web layer; this module only owns durable state and the privacy-preserving aggregates.
 */

export interface Integration {
  kind: IntegrationKind;
  provider: string;
  isEnabled: boolean;
  status: IntegrationStatus;
  config: Record<string, unknown>;
  lastCheckedAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

interface IntegrationRow {
  kind: IntegrationKind;
  provider: string;
  isEnabled: boolean;
  status: IntegrationStatus;
  config: Record<string, unknown>;
  lastCheckedAt: Date | null;
  lastError: string | null;
  updatedAt: Date;
}

function toIntegration(row: IntegrationRow): Integration {
  return {
    ...row,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listIntegrations(db: SqlExecutor): Promise<Integration[]> {
  const result = await db.query<IntegrationRow>(
    `select kind::text as kind, provider, is_enabled as "isEnabled",
            status::text as status, config, last_checked_at as "lastCheckedAt",
            last_error as "lastError", updated_at as "updatedAt"
       from integration
      order by kind`,
  );
  return result.rows.map(toIntegration);
}

export async function getIntegration(
  db: SqlExecutor,
  kind: IntegrationKind,
): Promise<Integration | null> {
  const result = await db.query<IntegrationRow>(
    `select kind::text as kind, provider, is_enabled as "isEnabled",
            status::text as status, config, last_checked_at as "lastCheckedAt",
            last_error as "lastError", updated_at as "updatedAt"
       from integration where kind = $1::integration_kind`,
    [kind],
  );
  return result.rows[0] ? toIntegration(result.rows[0]) : null;
}

export async function setIntegrationEnabled(
  db: SqlExecutor,
  kind: IntegrationKind,
  isEnabled: boolean,
  status: IntegrationStatus,
  lastError: string | null = null,
): Promise<Integration> {
  const result = await db.query<IntegrationRow>(
    `update integration
        set is_enabled = $2,
            status = $3::integration_status,
            last_checked_at = now(),
            last_error = $4
      where kind = $1::integration_kind
      returning kind::text as kind, provider, is_enabled as "isEnabled",
                status::text as status, config, last_checked_at as "lastCheckedAt",
                last_error as "lastError", updated_at as "updatedAt"`,
    [kind, isEnabled, status, lastError],
  );
  const row = result.rows[0];
  if (!row) throw new Error(`Integration ${kind} is missing`);
  return toIntegration(row);
}

export async function setIntegrationError(
  db: SqlExecutor,
  kind: IntegrationKind,
  lastError: string,
): Promise<void> {
  await db.query(
    `update integration
        set status = 'ERROR', last_checked_at = now(), last_error = $2
      where kind = $1::integration_kind`,
    [kind, lastError.slice(0, 2000)],
  );
}

/* ------------------------------------------------------------------ analytics (§42) */

export interface AnalyticsEventInput {
  path: string;
  referrerHost?: string | null;
  visitorHash: string;
}

export async function recordAnalyticsEvent(
  db: SqlExecutor,
  input: AnalyticsEventInput,
): Promise<void> {
  await db.query(
    `insert into analytics_event (path, referrer_host, visitor_hash)
     values ($1, $2, $3)`,
    [input.path, input.referrerHost?.slice(0, 255) ?? null, input.visitorHash],
  );
}

export interface AnalyticsSummary {
  pageViews: number;
  visitors: number;
  popularPages: { path: string; views: number }[];
  sources: { host: string; views: number }[];
  contactConversions: number;
  rangeDays: number;
}

export async function getAnalyticsSummary(
  db: SqlExecutor,
  rangeDays = 30,
): Promise<AnalyticsSummary> {
  const days = Math.min(Math.max(rangeDays, 1), 365);
  const [totals, pages, sources, contacts] = await Promise.all([
    db.query<{ pageViews: number; visitors: number }>(
      `select count(*)::int as "pageViews",
              count(distinct visitor_hash)::int as visitors
         from analytics_event
        where occurred_at >= now() - ($1::int * interval '1 day')`,
      [days],
    ),
    db.query<{ path: string; views: number }>(
      `select path, count(*)::int as views
         from analytics_event
        where occurred_at >= now() - ($1::int * interval '1 day')
        group by path
        order by views desc, path
        limit 10`,
      [days],
    ),
    db.query<{ host: string; views: number }>(
      `select coalesce(referrer_host, 'Direct') as host, count(*)::int as views
         from analytics_event
        where occurred_at >= now() - ($1::int * interval '1 day')
        group by coalesce(referrer_host, 'Direct')
        order by views desc, host
        limit 10`,
      [days],
    ),
    db.query<{ count: number }>(
      `select count(*)::int as count
         from contact_message
        where status <> 'SPAM' and created_at >= now() - ($1::int * interval '1 day')`,
      [days],
    ),
  ]);

  return {
    pageViews: totals.rows[0]?.pageViews ?? 0,
    visitors: totals.rows[0]?.visitors ?? 0,
    popularPages: pages.rows,
    sources: sources.rows,
    contactConversions: contacts.rows[0]?.count ?? 0,
    rangeDays: days,
  };
}

/* ------------------------------------------------------------------ webhooks (§56) */

export interface WebhookDelivery {
  id: string;
  event: string;
  endpoint: string;
  payload: Record<string, unknown>;
  status: DeliveryStatus;
  attempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

interface WebhookRow {
  id: string;
  event: string;
  endpoint: string;
  payload: Record<string, unknown>;
  status: DeliveryStatus;
  attempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  deliveredAt: Date | null;
  createdAt: Date;
}

function toWebhook(row: WebhookRow): WebhookDelivery {
  return {
    ...row,
    nextAttemptAt: row.nextAttemptAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function enqueueWebhookDelivery(
  db: SqlExecutor,
  input: { event: string; endpoint: string; payload: Record<string, unknown> },
): Promise<WebhookDelivery> {
  const result = await db.query<WebhookRow>(
    `insert into webhook_delivery (event, endpoint, payload)
     values ($1, $2, $3)
     returning id, event, endpoint, payload, status::text as status, attempts,
               next_attempt_at as "nextAttemptAt", last_error as "lastError",
               delivered_at as "deliveredAt", created_at as "createdAt"`,
    [input.event, input.endpoint, input.payload],
  );
  const row = result.rows[0];
  if (!row) throw new Error('The webhook delivery was not stored');
  return toWebhook(row);
}

export async function listDueWebhookDeliveries(
  db: SqlExecutor,
  limit = 10,
): Promise<WebhookDelivery[]> {
  const result = await db.query<WebhookRow>(
    `select id, event, endpoint, payload, status::text as status, attempts,
            next_attempt_at as "nextAttemptAt", last_error as "lastError",
            delivered_at as "deliveredAt", created_at as "createdAt"
       from webhook_delivery
      where status = 'PENDING' and attempts < 5 and next_attempt_at <= now()
      order by next_attempt_at, created_at
      limit $1`,
    [Math.min(Math.max(limit, 1), 50)],
  );
  return result.rows.map(toWebhook);
}

export async function markWebhookDelivered(db: SqlExecutor, id: string): Promise<void> {
  await db.query(
    `update webhook_delivery
        set status = 'SENT', attempts = attempts + 1, delivered_at = now(), last_error = null
      where id = $1`,
    [id],
  );
}

export async function markWebhookFailed(
  db: SqlExecutor,
  id: string,
  error: string,
  retryAfterSeconds = 60,
): Promise<void> {
  await db.query(
    `update webhook_delivery
        set attempts = attempts + 1,
            status = (case when attempts + 1 >= 5 then 'FAILED' else 'PENDING' end)::delivery_status,
            next_attempt_at = now() + ($3::int * interval '1 second'),
            last_error = $2
      where id = $1`,
    [id, error.slice(0, 2000), retryAfterSeconds],
  );
}

export async function countPendingWebhooks(db: SqlExecutor): Promise<number> {
  const result = await db.query<{ count: number }>(
    "select count(*)::int as count from webhook_delivery where status = 'PENDING'",
  );
  return result.rows[0]?.count ?? 0;
}
