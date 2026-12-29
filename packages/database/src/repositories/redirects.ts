import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';
import { recordAudit, type AuditAction } from './audit';

/**
 * Permanent link register (§50, §51). A changed slug inserts a row rather than editing the old
 * URL out of existence; deactivating keeps the history visible in the admin area.
 */

export interface RedirectRecord {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  note: string | null;
  isActive: boolean;
  createdByEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RedirectRow extends QueryResultRow, Omit<RedirectRecord, 'createdAt' | 'updatedAt'> {
  createdAt: Date;
  updatedAt: Date;
}

export interface RedirectActor {
  userId: string | null;
  email: string;
}

export class RedirectError extends Error {
  constructor(
    readonly code: 'invalid_input' | 'not_found' | 'duplicate_path',
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = 'RedirectError';
  }
}

const SELECT_REDIRECT = `
  select id, from_path as "fromPath", to_path as "toPath", status_code as "statusCode",
         note, is_active as "isActive", created_by_email as "createdByEmail",
         created_at as "createdAt", updated_at as "updatedAt"
    from redirect
`;

function mapRedirect(row: RedirectRow): RedirectRecord {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listRedirects(
  db: SqlExecutor,
  options: { activeOnly?: boolean } = {},
): Promise<RedirectRecord[]> {
  const result = await db.query<RedirectRow>(
    `${SELECT_REDIRECT}
      ${options.activeOnly ? 'where is_active' : ''}
      order by is_active desc, from_path`,
  );
  return result.rows.map(mapRedirect);
}

/** The map the middleware serves. Inactive rows are deliberately absent. */
export async function getActiveRedirectMap(db: SqlExecutor): Promise<Record<string, string>> {
  const result = await db.query<{ fromPath: string; toPath: string }>(
    `select from_path as "fromPath", to_path as "toPath" from redirect where is_active`,
  );
  return Object.fromEntries(result.rows.map((row) => [row.fromPath, row.toPath]));
}

async function auditRedirect(
  db: SqlExecutor,
  action: AuditAction,
  id: string,
  actor: RedirectActor,
  metadata: Record<string, unknown>,
): Promise<void> {
  await recordAudit(db, {
    action,
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'redirect',
    entityId: id,
    metadata,
  });
}

export async function createRedirect(
  db: SqlExecutor,
  input: { fromPath: string; toPath: string; note?: string | null },
  actor: RedirectActor,
): Promise<RedirectRecord> {
  let result;
  try {
    result = await db.query<RedirectRow>(
      `insert into redirect (from_path, to_path, note, created_by_user_id, created_by_email)
       values ($1, $2, $3, $4, $5)
       returning id, from_path as "fromPath", to_path as "toPath",
                 status_code as "statusCode", note, is_active as "isActive",
                 created_by_email as "createdByEmail", created_at as "createdAt",
                 updated_at as "updatedAt"`,
      [input.fromPath, input.toPath, input.note ?? null, actor.userId, actor.email],
    );
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new RedirectError('duplicate_path', 'That path already has an active redirect', 409);
    }
    throw error;
  }

  const row = result.rows[0];
  if (!row) throw new RedirectError('invalid_input', 'The redirect was not created', 400);

  await auditRedirect(db, 'REDIRECT_CREATED', row.id, actor, {
    fromPath: row.fromPath,
    toPath: row.toPath,
  });
  return mapRedirect(row);
}

export async function updateRedirect(
  db: SqlExecutor,
  id: string,
  input: { toPath?: string; note?: string | null; isActive?: boolean },
  actor: RedirectActor,
): Promise<RedirectRecord> {
  const assignments: string[] = [];
  const values: unknown[] = [];

  if (input.toPath !== undefined) {
    assignments.push(`to_path = $${assignments.length + 1}`);
    values.push(input.toPath);
  }
  if (input.note !== undefined) {
    assignments.push(`note = $${assignments.length + 1}`);
    values.push(input.note);
  }
  if (input.isActive !== undefined) {
    assignments.push(`is_active = $${assignments.length + 1}`);
    values.push(input.isActive);
  }
  if (assignments.length === 0) {
    throw new RedirectError('invalid_input', 'Nothing to change', 400);
  }

  let result;
  try {
    result = await db.query<RedirectRow>(
      `update redirect set ${assignments.join(', ')}
        where id = $${assignments.length + 1}
        returning id, from_path as "fromPath", to_path as "toPath",
                  status_code as "statusCode", note, is_active as "isActive",
                  created_by_email as "createdByEmail", created_at as "createdAt",
                  updated_at as "updatedAt"`,
      [...values, id],
    );
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new RedirectError('duplicate_path', 'That path already has an active redirect', 409);
    }
    throw error;
  }

  const row = result.rows[0];
  if (!row) throw new RedirectError('not_found', 'That redirect does not exist', 404);

  await auditRedirect(
    db,
    input.isActive === false ? 'REDIRECT_DEACTIVATED' : 'REDIRECT_UPDATED',
    row.id,
    actor,
    { fromPath: row.fromPath, toPath: row.toPath, isActive: row.isActive },
  );
  return mapRedirect(row);
}

/**
 * Called by the CMS when a slug changes. The previous address keeps working, which is the whole
 * point of §51; an existing active redirect for the same path is left alone.
 */
export async function recordSlugRedirect(
  db: SqlExecutor,
  input: { fromPath: string; toPath: string; note: string },
  actor: RedirectActor,
): Promise<void> {
  const result = await db.query<{ id: string }>(
    `insert into redirect (from_path, to_path, note, created_by_user_id, created_by_email)
     values ($1, $2, $3, $4, $5)
     on conflict (from_path) where is_active do nothing
     returning id`,
    [input.fromPath, input.toPath, input.note, actor.userId, actor.email],
  );

  const id = result.rows[0]?.id;
  if (id) {
    await auditRedirect(db, 'REDIRECT_CREATED', id, actor, {
      fromPath: input.fromPath,
      toPath: input.toPath,
      automatic: true,
    });
  }
}
