import type {
  ContactAttemptOutcome,
  ContactStatus,
  DeliveryStatus,
  NotificationChannel,
  NotificationKind,
} from '@portfolio/domain';
import type { SqlExecutor } from '../sql';

/**
 * Contact inbox and notification storage (§43, §44). The public API writes here; only the
 * Super Admin portal reads the messages. Notification rows are the durable in-app channel, so a
 * contact submission still reaches the owner when no email provider is configured.
 */

export type ContactErrorCode = 'not_found' | 'invalid_state';

export class ContactError extends Error {
  constructor(
    readonly code: ContactErrorCode,
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = 'ContactError';
  }
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  spamReason: string | null;
  sourcePath: string | null;
  notificationSentAt: string | null;
  respondedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ContactRow {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  spamReason: string | null;
  sourcePath: string | null;
  notificationSentAt: Date | null;
  respondedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function toContact(row: ContactRow): ContactMessage {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    message: row.message,
    status: row.status,
    spamReason: row.spamReason,
    sourcePath: row.sourcePath,
    notificationSentAt: row.notificationSentAt?.toISOString() ?? null,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const CONTACT_COLUMNS = `
  id, name, email, subject, message, status::text as status,
  spam_reason as "spamReason", source_path as "sourcePath",
  notification_sent_at as "notificationSentAt", responded_at as "respondedAt",
  archived_at as "archivedAt", created_at as "createdAt", updated_at as "updatedAt"
`;

export interface NewContactMessage {
  name: string;
  email: string;
  subject: string;
  message: string;
  sourcePath?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
  spamReason?: string | null;
}

export async function createContactMessage(
  db: SqlExecutor,
  input: NewContactMessage,
): Promise<ContactMessage> {
  const result = await db.query<ContactRow>(
    `insert into contact_message (name, email, subject, message, source_path, ip_hash, user_agent, spam_reason)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning ${CONTACT_COLUMNS}`,
    [
      input.name,
      input.email,
      input.subject,
      input.message,
      input.sourcePath ?? null,
      input.ipHash ?? null,
      input.userAgent?.slice(0, 400) ?? null,
      input.spamReason ?? null,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new ContactError('invalid_state', 'The contact message was not stored', 500);
  return toContact(row);
}

export async function getContactMessage(
  db: SqlExecutor,
  id: string,
): Promise<ContactMessage | null> {
  const result = await db.query<ContactRow>(
    `select ${CONTACT_COLUMNS} from contact_message where id = $1`,
    [id],
  );
  return result.rows[0] ? toContact(result.rows[0]) : null;
}

export interface ContactListQuery {
  status?: ContactStatus;
  page?: number;
  pageSize?: number;
}

export interface ContactListResult {
  rows: ContactMessage[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<ContactStatus, number>;
}

export async function listContactMessages(
  db: SqlExecutor,
  query: ContactListQuery = {},
): Promise<ContactListResult> {
  const page = Math.max(query.page ?? 1, 1);
  const pageSize = Math.min(Math.max(query.pageSize ?? 25, 1), 100);
  const values: unknown[] = [];
  let where = '';

  if (query.status) {
    values.push(query.status);
    where = `where status = $${values.length}::contact_status`;
  }

  const totalResult = await db.query<{ count: number }>(
    `select count(*)::int as count from contact_message ${where}`,
    values,
  );

  const rowsResult = await db.query<ContactRow>(
    `select ${CONTACT_COLUMNS}
       from contact_message
       ${where}
      order by created_at desc
      limit $${values.length + 1} offset $${values.length + 2}`,
    [...values, pageSize, (page - 1) * pageSize],
  );

  const countsResult = await db.query<{ status: ContactStatus; count: number }>(
    `select status::text as status, count(*)::int as count
       from contact_message
      group by status`,
  );
  const counts = Object.fromEntries(
    ['NEW', 'READ', 'IN_PROGRESS', 'RESPONDED', 'ARCHIVED', 'SPAM'].map((status) => [status, 0]),
  ) as Record<ContactStatus, number>;
  for (const row of countsResult.rows) counts[row.status] = row.count;

  return {
    rows: rowsResult.rows.map(toContact),
    total: totalResult.rows[0]?.count ?? 0,
    page,
    pageSize,
    counts,
  };
}

const CONTACT_TRANSITIONS: Record<ContactStatus, readonly ContactStatus[]> = {
  NEW: ['READ', 'IN_PROGRESS', 'RESPONDED', 'ARCHIVED', 'SPAM'],
  READ: ['IN_PROGRESS', 'RESPONDED', 'ARCHIVED', 'SPAM'],
  IN_PROGRESS: ['READ', 'RESPONDED', 'ARCHIVED', 'SPAM'],
  RESPONDED: ['READ', 'ARCHIVED', 'SPAM'],
  ARCHIVED: ['READ', 'SPAM'],
  SPAM: ['READ', 'ARCHIVED'],
};

export async function updateContactStatus(
  db: SqlExecutor,
  id: string,
  status: ContactStatus,
): Promise<ContactMessage> {
  const current = await getContactMessage(db, id);
  if (!current) throw new ContactError('not_found', 'That contact message does not exist', 404);
  if (current.status !== status && !CONTACT_TRANSITIONS[current.status].includes(status)) {
    throw new ContactError(
      'invalid_state',
      `A ${current.status.toLowerCase()} message cannot become ${status.toLowerCase()}`,
      409,
    );
  }

  const result = await db.query<ContactRow>(
    `update contact_message
        set status = $2::contact_status,
            responded_at = case when $2 = 'RESPONDED' then now() else responded_at end,
            archived_at = case when $2 = 'ARCHIVED' then now() else archived_at end
      where id = $1
      returning ${CONTACT_COLUMNS}`,
    [id, status],
  );
  const row = result.rows[0];
  if (!row) throw new ContactError('not_found', 'That contact message does not exist', 404);
  return toContact(row);
}

export async function markContactNotified(db: SqlExecutor, id: string): Promise<void> {
  await db.query('update contact_message set notification_sent_at = now() where id = $1', [id]);
}

export async function recordContactAttempt(
  db: SqlExecutor,
  input: { ipHash: string; outcome: ContactAttemptOutcome },
): Promise<void> {
  await db.query(
    'insert into contact_attempt (ip_hash, outcome) values ($1, $2::contact_attempt_outcome)',
    [input.ipHash, input.outcome],
  );
}

export async function countRecentContactAttempts(
  db: SqlExecutor,
  ipHash: string,
  windowMinutes: number,
): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count
       from contact_attempt
      where ip_hash = $1 and created_at >= now() - ($2::int * interval '1 minute')`,
    [ipHash, windowMinutes],
  );
  return result.rows[0]?.count ?? 0;
}

export async function countContactMessages(
  db: SqlExecutor,
): Promise<{ total: number; unread: number; new: number }> {
  const result = await db.query<{ total: number; unread: number; new: number }>(
    `select count(*)::int as total,
            count(*) filter (where status = 'NEW')::int as "new",
            count(*) filter (where status = 'NEW')::int as unread
       from contact_message`,
  );
  return result.rows[0] ?? { total: 0, unread: 0, new: 0 };
}

/* ------------------------------------------------------------------ notifications (§44) */

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

interface NotificationRow {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: Date | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

function toNotification(row: NotificationRow): Notification {
  return {
    ...row,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createNotification(
  db: SqlExecutor,
  input: {
    kind: NotificationKind;
    title: string;
    body: string;
    entityType?: string | null;
    entityId?: string | null;
    metadata?: Record<string, unknown> | null;
  },
): Promise<Notification> {
  const result = await db.query<NotificationRow>(
    `insert into notification (kind, title, body, entity_type, entity_id, metadata)
     values ($1::notification_kind, $2, $3, $4, $5, $6)
     returning id, kind::text as kind, title, body, entity_type as "entityType",
               entity_id as "entityId", is_read as "isRead", read_at as "readAt",
               metadata, created_at as "createdAt"`,
    [
      input.kind,
      input.title,
      input.body,
      input.entityType ?? null,
      input.entityId ?? null,
      input.metadata ?? null,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new ContactError('invalid_state', 'The notification was not stored', 500);
  return toNotification(row);
}

export async function listNotifications(
  db: SqlExecutor,
  limit = 50,
): Promise<Notification[]> {
  const result = await db.query<NotificationRow>(
    `select id, kind::text as kind, title, body, entity_type as "entityType",
            entity_id as "entityId", is_read as "isRead", read_at as "readAt",
            metadata, created_at as "createdAt"
       from notification
      order by created_at desc
      limit $1`,
    [Math.min(Math.max(limit, 1), 200)],
  );
  return result.rows.map(toNotification);
}

export async function countUnreadNotifications(db: SqlExecutor): Promise<number> {
  const result = await db.query<{ count: number }>(
    'select count(*)::int as count from notification where not is_read',
  );
  return result.rows[0]?.count ?? 0;
}

export async function markNotificationRead(db: SqlExecutor, id: string): Promise<void> {
  await db.query(
    'update notification set is_read = true, read_at = coalesce(read_at, now()) where id = $1',
    [id],
  );
}

export async function recordNotificationDelivery(
  db: SqlExecutor,
  input: {
    notificationId: string;
    channel: NotificationChannel;
    provider: string;
    status: DeliveryStatus;
    attempts?: number;
    lastError?: string | null;
    sentAt?: boolean;
  },
): Promise<void> {
  await db.query(
    `insert into notification_delivery
       (notification_id, channel, provider, status, attempts, last_error, sent_at)
     values ($1, $2::notification_channel, $3, $4::delivery_status, $5, $6,
             case when $4 = 'SENT' then now() else null end)
     on conflict (notification_id, channel, provider) do update
       set status = excluded.status,
           attempts = notification_delivery.attempts + excluded.attempts,
           last_error = excluded.last_error,
           sent_at = coalesce(notification_delivery.sent_at, excluded.sent_at)`,
    [
      input.notificationId,
      input.channel,
      input.provider,
      input.status,
      input.attempts ?? 1,
      input.lastError?.slice(0, 2000) ?? null,
    ],
  );
}
