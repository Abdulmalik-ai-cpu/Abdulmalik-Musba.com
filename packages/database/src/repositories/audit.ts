import { redactRecord } from '@portfolio/utilities';
import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';

/** Administrative actions worth recording (§38). New actions are added here, not inline. */
export const auditActionValues = [
  'ADMIN_USER_CREATED',
  'ADMIN_USER_DISABLED',
  'ADMIN_USER_ENABLED',
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGIN_BLOCKED',
  'LOGOUT',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'MFA_ENROLLED',
  'MFA_DISABLED',
  'MFA_FAILED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'RECOVERY_TOKEN_ISSUED',
  'MEDIA_UPLOAD_VALIDATED',
  'MEDIA_UPLOAD_REJECTED',
  'MEDIA_UPLOADED',
  'MEDIA_UPDATED',
  'MEDIA_DELETED',
  'MEDIA_LINKED',
  'MEDIA_UNLINKED',
  'PRIVATE_DATA_UPDATED',
  'PROFILE_UPDATED',
  'BIOGRAPHY_UPDATED',
  'SETTINGS_UPDATED',
  'SECTION_SETTINGS_UPDATED',
  'CONTENT_CREATED',
  'CONTENT_UPDATED',
  'CONTENT_PUBLISHED',
  'CONTENT_UNPUBLISHED',
  'CONTENT_SCHEDULED',
  'CONTENT_ARCHIVED',
  'CONTENT_RESTORED',
  'CONTENT_DUPLICATED',
  'CONTENT_DELETED',
  'CONTENT_REORDERED',
  'CONTENT_REVISION_RESTORED',
  'CONTENT_AUTO_PUBLISHED',
  'CONTACT_STATUS_CHANGED',
  'NOTIFICATION_READ',
  'INTEGRATION_UPDATED',
  'INTEGRATION_TESTED',
  'WEBHOOK_RETRIED',
] as const;
export type AuditAction = (typeof auditActionValues)[number];

export interface AuditEntryInput {
  action: AuditAction;
  actorUserId?: string | null;
  actorEmail?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  previousState?: Record<string, unknown> | null;
  resultingState?: Record<string, unknown> | null;
  ipHash?: string | null;
  userAgent?: string | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  actorUserId: string | null;
  actorEmail: string | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipHash: string | null;
  createdAt: Date;
}

interface AuditRow extends QueryResultRow {
  id: string;
  action: string;
  actorUserId: string | null;
  actorEmail: string | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipHash: string | null;
  createdAt: Date;
}

const redactOrNull = (
  value: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null => (value ? redactRecord(value) : null);

/**
 * Appends an audit row. Metadata is redacted here as well as at the call site, so a caller that
 * forgets cannot write a password or token into the trail (§120).
 */
export async function recordAudit(db: SqlExecutor, entry: AuditEntryInput): Promise<string> {
  const result = await db.query<{ id: string }>(
    `insert into audit_log
       (actor_user_id, actor_email, action, entity_type, entity_id, metadata,
        previous_state, resulting_state, ip_hash, user_agent)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     returning id`,
    [
      entry.actorUserId ?? null,
      entry.actorEmail ?? null,
      entry.action,
      entry.entityType ?? null,
      entry.entityId ?? null,
      redactOrNull(entry.metadata),
      redactOrNull(entry.previousState),
      redactOrNull(entry.resultingState),
      entry.ipHash ?? null,
      entry.userAgent?.slice(0, 400) ?? null,
    ],
  );

  const id = result.rows[0]?.id;
  if (!id) throw new Error('Writing the audit entry returned no row');
  return String(id);
}

export async function listAuditEntries(
  db: SqlExecutor,
  options: { limit?: number; offset?: number } = {},
): Promise<AuditEntry[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);

  const result = await db.query<AuditRow>(
    `select id, action,
            actor_user_id as "actorUserId",
            actor_email as "actorEmail",
            entity_type as "entityType",
            entity_id as "entityId",
            metadata,
            ip_hash as "ipHash",
            created_at as "createdAt"
       from audit_log
      order by created_at desc, id desc
      limit $1 offset $2`,
    [limit, offset],
  );

  return result.rows.map((row) => ({ ...row, id: String(row.id) }));
}

export async function countAuditEntries(db: SqlExecutor): Promise<number> {
  const result = await db.query<{ count: number }>('select count(*)::int as count from audit_log');
  return result.rows[0]?.count ?? 0;
}
