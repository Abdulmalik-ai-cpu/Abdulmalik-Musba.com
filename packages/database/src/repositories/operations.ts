import { createHash } from 'node:crypto';
import type { SqlExecutor } from '../sql';
import { contentEntities, publishableEntityKeys } from '../admin/content-config';

/**
 * Operational records (§46, §67). The error ledger deliberately holds a small shape: a digest,
 * the route and the error name/message. Request bodies, query strings, headers and stacks stay
 * out of the database (§120).
 */
export type ErrorSource = 'server' | 'api' | 'page';

export interface ErrorEventInput {
  source: ErrorSource;
  error: unknown;
  route?: string | null;
  method?: string | null;
  statusCode?: number | null;
  requestId?: string | null;
}

export interface ErrorEvent {
  id: string;
  occurredAt: string;
  source: ErrorSource;
  route: string | null;
  method: string | null;
  statusCode: number | null;
  errorName: string;
  message: string;
  digest: string;
  requestId: string | null;
}

interface ErrorRow {
  id: string;
  occurred_at: Date | string;
  source: ErrorSource;
  route: string | null;
  method: string | null;
  status_code: number | null;
  error_name: string;
  message: string;
  digest: string;
  request_id: string | null;
}

export interface OperationalQueues {
  dueScheduled: number;
  pendingWebhooks: number;
  failedDeliveries24h: number;
}

function errorParts(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack ?? '' };
  }
  return { name: 'UnknownError', message: String(error), stack: '' };
}

function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

function toErrorEvent(row: ErrorRow): ErrorEvent {
  return {
    id: row.id,
    occurredAt:
      row.occurred_at instanceof Date ? row.occurred_at.toISOString() : String(row.occurred_at),
    source: row.source,
    route: row.route,
    method: row.method,
    statusCode: row.status_code,
    errorName: row.error_name,
    message: row.message,
    digest: row.digest,
    requestId: row.request_id,
  };
}

/** Write one error row. The digest identifies repeats without storing the stack or its values. */
export async function recordErrorEvent(db: SqlExecutor, input: ErrorEventInput): Promise<void> {
  const parts = errorParts(input.error);
  const digest = createHash('sha256')
    .update(`${parts.name}\n${parts.message}\n${parts.stack}`)
    .digest('hex');

  await db.query(
    `insert into error_event
       (source, route, method, status_code, error_name, message, digest, request_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.source,
      input.route ? truncate(input.route, 500) : null,
      input.method ? truncate(input.method.toUpperCase(), 16) : null,
      input.statusCode ?? null,
      truncate(parts.name, 120),
      truncate(parts.message, 2000),
      digest,
      input.requestId ? truncate(input.requestId, 120) : null,
    ],
  );
}

export async function listRecentErrorEvents(db: SqlExecutor, limit = 20): Promise<ErrorEvent[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const result = await db.query<ErrorRow>(
    `select id, occurred_at, source, route, method, status_code, error_name, message, digest,
            request_id
       from error_event
      order by occurred_at desc
      limit $1`,
    [safeLimit],
  );
  return result.rows.map(toErrorEvent);
}

export async function countRecentErrorEvents(db: SqlExecutor, hours = 24): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count
       from error_event
      where occurred_at >= now() - make_interval(hours => $1)`,
    [Math.min(Math.max(Math.trunc(hours), 1), 24 * 90)],
  );
  return result.rows[0]?.count ?? 0;
}

/** Real counts for the two queues that can be processed without a hosted cron provider (§68). */
export async function getOperationalQueues(db: SqlExecutor): Promise<OperationalQueues> {
  let dueScheduled = 0;
  for (const entity of publishableEntityKeys) {
    const config = contentEntities[entity];
    const result = await db.query<{ count: number }>(
      `select count(*)::int as count
         from ${config.table}
        where publish_state = 'SCHEDULED' and scheduled_for is not null
          and scheduled_for <= now() and deleted_at is null`,
    );
    dueScheduled += result.rows[0]?.count ?? 0;
  }

  const pending = await db.query<{ count: number }>(
    `select count(*)::int as count
       from webhook_delivery
      where status = 'PENDING' and next_attempt_at <= now()`,
  );
  const failed = await db.query<{ count: number }>(
    `select count(*)::int as count
       from notification_delivery
      where status = 'FAILED' and created_at >= now() - interval '24 hours'`,
  );

  return {
    dueScheduled,
    pendingWebhooks: pending.rows[0]?.count ?? 0,
    failedDeliveries24h: failed.rows[0]?.count ?? 0,
  };
}
