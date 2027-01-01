import { publicPathForEntity } from '@portfolio/domain';
import type { SqlExecutor } from '../sql';
import {
  contentEntities,
  contentEntity,
  isContentEntity,
  publishableEntityKeys,
  type ContentEntityConfig,
  type ContentEntityKey,
} from './content-config';
import { recordAudit, type AuditAction } from '../repositories/audit';
import { deactivateRedirectsFrom, recordRedirect } from '../repositories/seo';

/**
 * The CMS service (§12, §13, §14, §84-§87). Every mutation writes three things in one
 * transaction: the row, a revision snapshot and an audit entry. The functions take a
 * SqlExecutor so a route can wrap them in `withTransaction`.
 */

export type ContentErrorCode =
  'unknown_entity' | 'not_found' | 'invalid_input' | 'invalid_state' | 'duplicate_slug';

export class ContentError extends Error {
  constructor(
    readonly code: ContentErrorCode,
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = 'ContentError';
  }
}

export interface ContentActor {
  userId: string | null;
  email: string;
  ipHash?: string | null;
  userAgent?: string | null;
}

export const systemActor: ContentActor = { userId: null, email: 'system' };

export type ContentRow = Record<string, unknown>;

export interface ContentListQuery {
  search?: string;
  publishState?: string;
  sort?: string;
  direction?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
  includeDeleted?: boolean;
  parentId?: string;
}

export interface ContentListResult {
  rows: ContentRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RevisionSummary {
  id: string;
  version: number;
  action: string;
  summary: string | null;
  publishState: string | null;
  editorEmail: string | null;
  createdAt: string;
}

const PUBLISH_ACTIONS = new Set([
  'publish',
  'unpublish',
  'schedule',
  'archive',
  'restore',
  'review',
  'draft',
]);

const ACTION_AUDIT: Record<string, AuditAction> = {
  publish: 'CONTENT_PUBLISHED',
  unpublish: 'CONTENT_UNPUBLISHED',
  schedule: 'CONTENT_SCHEDULED',
  archive: 'CONTENT_ARCHIVED',
  restore: 'CONTENT_RESTORED',
  review: 'CONTENT_UPDATED',
  draft: 'CONTENT_UPDATED',
};

function configFor(entity: string): ContentEntityConfig {
  if (!isContentEntity(entity)) {
    throw new ContentError('unknown_entity', `Unknown content entity: ${entity}`, 404);
  }
  return contentEntity(entity);
}

const snakeToCamel = (value: string): string =>
  value.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

/** A database row becomes the shape the API and the forms speak: camelCase, plus relations. */
export function mapRow(
  config: ContentEntityConfig,
  row: ContentRow,
  related: Record<string, string[]> = {},
): ContentRow {
  const mapped: ContentRow = { id: row.id };

  for (const [key, column] of Object.entries(config.columns)) {
    mapped[key] = row[column] ?? null;
  }

  if (config.parent) {
    mapped[config.parent.inputKey] = row[config.parent.column] ?? null;
  }

  for (const key of [
    'publish_state',
    'scheduled_for',
    'published_at',
    'created_at',
    'updated_at',
    'deleted_at',
  ]) {
    if (key in row) {
      const value = row[key];
      mapped[snakeToCamel(key)] = value instanceof Date ? value.toISOString() : value;
    }
  }

  return { ...mapped, ...related };
}

function pickValues(
  config: ContentEntityConfig,
  input: Record<string, unknown>,
): { columns: string[]; values: unknown[] } {
  const columns: string[] = [];
  const values: unknown[] = [];

  for (const [key, column] of Object.entries(config.columns)) {
    if (!(key in input)) continue;
    const value = input[key];
    if (value === undefined) continue;
    columns.push(column);
    values.push(value);
  }

  return { columns, values };
}

function mapDatabaseError(error: unknown): never {
  const code = (error as { code?: string }).code;
  if (code === '23505') {
    throw new ContentError('duplicate_slug', 'That slug or unique value is already in use', 409);
  }
  if (code === '23503') {
    throw new ContentError('invalid_input', 'A referenced record does not exist', 400);
  }
  if (code === '23514' || code === '23502') {
    throw new ContentError('invalid_input', 'The database refused the values', 400);
  }
  throw error;
}

async function nextRevisionVersion(db: SqlExecutor, entity: string, id: string): Promise<number> {
  const result = await db.query<{ next: number }>(
    `select coalesce(max(version), 0) + 1 as next
       from revision where entity_type = $1 and entity_id = $2`,
    [contentEntity(entity).table, id],
  );
  return result.rows[0]?.next ?? 1;
}

async function writeRevision(
  db: SqlExecutor,
  entity: string,
  id: string,
  action: string,
  actor: ContentActor | null,
  summary: string | null,
): Promise<void> {
  const config = contentEntity(entity);
  const version = await nextRevisionVersion(db, entity, id);
  // Registers without a publishing lifecycle store a null state in their revisions.
  const stateColumn = config.publishable ? 't.publish_state' : 'null::text';
  const snapshot = await db.query<{ snapshot: unknown; publishState: string | null }>(
    `select to_jsonb(t) as snapshot, ${stateColumn} as "publishState"
       from ${config.table} t where t.id = $1`,
    [id],
  );
  const row = snapshot.rows[0];
  if (!row) return;

  await db.query(
    `insert into revision
       (entity_type, entity_id, version, action, summary, publish_state, snapshot,
        editor_user_id, editor_email)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      config.table,
      id,
      version,
      action,
      summary,
      row.publishState,
      row.snapshot,
      actor?.userId ?? null,
      actor?.email ?? null,
    ],
  );
}

async function audit(
  db: SqlExecutor,
  action: AuditAction,
  entity: string,
  id: string | null,
  actor: ContentActor,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await recordAudit(db, {
    action,
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: contentEntity(entity).table,
    entityId: id,
    metadata,
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });
}

async function relationIds(
  db: SqlExecutor,
  config: ContentEntityConfig,
  id: string,
): Promise<Record<string, string[]>> {
  const related: Record<string, string[]> = {};
  for (const relation of config.relations ?? []) {
    const result = await db.query<{ id: string }>(
      `select ${relation.remoteColumn} as id from ${relation.table}
        where ${relation.localColumn} = $1 order by 1`,
      [id],
    );
    related[relation.inputKey] = result.rows.map((row) => row.id);
  }
  return related;
}

async function replaceRelations(
  db: SqlExecutor,
  config: ContentEntityConfig,
  id: string,
  input: Record<string, unknown>,
): Promise<void> {
  for (const relation of config.relations ?? []) {
    if (!(relation.inputKey in input)) continue;
    const ids = Array.isArray(input[relation.inputKey])
      ? (input[relation.inputKey] as string[])
      : [];
    await db.query(`delete from ${relation.table} where ${relation.localColumn} = $1`, [id]);
    for (const relatedId of [...new Set(ids)]) {
      await db.query(
        `insert into ${relation.table} (${relation.localColumn}, ${relation.remoteColumn})
         values ($1, $2) on conflict do nothing`,
        [id, relatedId],
      );
    }
  }
}

/* ------------------------------------------------------------------------------ reads */

export async function listContent(
  db: SqlExecutor,
  entity: string,
  query: ContentListQuery = {},
): Promise<ContentListResult> {
  const config = configFor(entity);
  const page = Math.max(query.page ?? 1, 1);
  const pageSize = Math.min(Math.max(query.pageSize ?? 20, 1), 100);
  const values: unknown[] = [];
  const where: string[] = [];

  if (config.softDelete !== false) {
    where.push(query.includeDeleted ? 'deleted_at is not null' : 'deleted_at is null');
  }

  if (config.parent && query.parentId) {
    values.push(query.parentId);
    where.push(`${config.parent.column} = $${values.length}`);
  }

  if (query.publishState && config.publishable) {
    values.push(query.publishState);
    where.push(`publish_state = $${values.length}`);
  }

  if (query.search) {
    values.push(`%${query.search}%`);
    const term = `$${values.length}`;
    where.push(`(${config.searchColumns.map((column) => `${column} ilike ${term}`).join(' or ')})`);
  }

  const sortColumn =
    query.sort && Object.values(config.columns).includes(query.sort as never)
      ? query.sort
      : config.defaultSort.column;
  const direction = query.direction ?? config.defaultSort.direction;
  const whereSql = `where ${where.join(' and ')}`;

  const totalResult = await db.query<{ total: number }>(
    `select count(*)::int as total from ${config.table} ${whereSql}`,
    values,
  );

  const rowsResult = await db.query(
    `select * from ${config.table} ${whereSql}
      order by ${sortColumn} ${direction} nulls last, id
      limit $${values.length + 1} offset $${values.length + 2}`,
    [...values, pageSize, (page - 1) * pageSize],
  );

  return {
    rows: rowsResult.rows.map((row) => mapRow(config, row)),
    total: totalResult.rows[0]?.total ?? 0,
    page,
    pageSize,
  };
}

export async function getContent(db: SqlExecutor, entity: string, id: string): Promise<ContentRow> {
  const config = configFor(entity);
  const result = await db.query(`select * from ${config.table} where id = $1`, [id]);
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That record does not exist', 404);
  return mapRow(config, row, await relationIds(db, config, id));
}

/* ---------------------------------------------------------------------------- writes */

export interface WriteOptions {
  parentId?: string | null;
  summary?: string | null;
}

export async function createContent(
  db: SqlExecutor,
  entity: string,
  input: Record<string, unknown>,
  actor: ContentActor,
  options: WriteOptions = {},
): Promise<ContentRow> {
  const config = configFor(entity);
  const picked = pickValues(config, input);
  const columns = [...picked.columns];
  const values = [...picked.values];

  if (config.parent) {
    if (!options.parentId) {
      throw new ContentError('invalid_input', 'This record needs a parent', 400);
    }
    columns.push(config.parent.column);
    values.push(options.parentId);
  }

  if (columns.length === 0) throw new ContentError('invalid_input', 'Nothing to save', 400);

  const placeholders = columns.map((_, index) => `$${index + 1}`);

  try {
    const result = await db.query(
      `insert into ${config.table} (${columns.join(', ')})
       values (${placeholders.join(', ')})
       returning *`,
      values,
    );
    const row = result.rows[0];
    if (!row) throw new ContentError('invalid_input', 'The record was not created', 400);
    const id = String(row.id);

    await replaceRelations(db, config, id, input);
    await writeRevision(db, entity, id, 'CREATED', actor, options.summary ?? null);
    await audit(db, 'CONTENT_CREATED', entity, id, actor, { fields: Object.keys(input) });

    return getContent(db, entity, id);
  } catch (error) {
    if (error instanceof ContentError) throw error;
    mapDatabaseError(error);
  }
}

/**
 * §51: a published URL that moves leaves a permanent redirect behind. The old slug is read before
 * the update and compared after it, so only a real change writes to the ledger.
 */
async function preserveOldPath(
  db: SqlExecutor,
  entity: string,
  config: ContentEntityConfig,
  id: string,
): Promise<string | null> {
  if (!config.slugColumn) return null;
  const result = await db.query<{ slug: string | null }>(
    `select ${config.slugColumn} as slug from ${config.table} where id = $1`,
    [id],
  );
  return publicPathForEntity(entity, result.rows[0]?.slug ?? null);
}

async function recordMovedPath(
  db: SqlExecutor,
  entity: string,
  previousPath: string | null,
  input: Record<string, unknown>,
  actor: ContentActor,
): Promise<void> {
  const nextPath = publicPathForEntity(entity, (input.slug as string | undefined) ?? null);
  if (!previousPath || !nextPath || previousPath === nextPath) return;
  await recordRedirect(db, {
    fromPath: previousPath,
    toPath: nextPath,
    kind: 'PERMANENT',
    reason: 'Slug changed; the old URL keeps working (§51)',
    createdBy: actor.userId,
  });
  await deactivateRedirectsFrom(db, nextPath);
}

export async function updateContent(
  db: SqlExecutor,
  entity: string,
  id: string,
  input: Record<string, unknown>,
  actor: ContentActor,
  options: WriteOptions = {},
): Promise<ContentRow> {
  const config = configFor(entity);
  const picked = pickValues(config, input);
  // A relation edit (tags, skills, links) is a real change even when no column moves.
  const touchesRelations = (config.relations ?? []).some((relation) => relation.inputKey in input);

  if (picked.columns.length === 0 && !touchesRelations) {
    throw new ContentError('invalid_input', 'Nothing to save', 400);
  }

  const previousPath = await preserveOldPath(db, entity, config, id);

  try {
    if (picked.columns.length > 0) {
      const assignments = picked.columns.map((column, index) => `${column} = $${index + 1}`);
      const result = await db.query(
        `update ${config.table} set ${assignments.join(', ')}
          where id = $${picked.values.length + 1} and deleted_at is null
          returning id`,
        [...picked.values, id],
      );
      if (!result.rows[0]) throw new ContentError('not_found', 'That record does not exist', 404);
    } else {
      const exists = await db.query(
        `select 1 from ${config.table} where id = $1 and deleted_at is null`,
        [id],
      );
      if (!exists.rows[0]) throw new ContentError('not_found', 'That record does not exist', 404);
    }

    await replaceRelations(db, config, id, input);
    await writeRevision(db, entity, id, 'UPDATED', actor, options.summary ?? null);
    await audit(db, 'CONTENT_UPDATED', entity, id, actor, { fields: Object.keys(input) });
    await recordMovedPath(db, entity, previousPath, input, actor);

    return getContent(db, entity, id);
  } catch (error) {
    if (error instanceof ContentError) throw error;
    mapDatabaseError(error);
  }
}

export interface PublishOptions {
  action: string;
  scheduledFor?: string | null;
  summary?: string | null;
}

export async function applyPublishAction(
  db: SqlExecutor,
  entity: string,
  id: string,
  options: PublishOptions,
  actor: ContentActor,
): Promise<ContentRow> {
  const config = configFor(entity);
  if (!config.publishable) {
    throw new ContentError('invalid_state', 'This record does not publish', 400);
  }
  if (!PUBLISH_ACTIONS.has(options.action)) {
    throw new ContentError('invalid_input', 'Unknown publishing action', 400);
  }

  const result = await db.query(
    `select * from ${config.table} where id = $1 and deleted_at is null`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That record does not exist', 404);

  const current = String(row.publish_state);
  // Pages and links have no per-record audience, so a missing column means "public site content".
  const visibility = 'visibility' in row ? String(row.visibility) : 'PUBLIC';
  const now = new Date();

  let publishState: string;
  let scheduledFor: Date | null = null;
  let publishedAt: Date | null = (row.published_at as Date | null) ?? null;
  let revisionAction: string;
  let message = options.summary ?? null;

  switch (options.action) {
    case 'publish': {
      if (visibility !== 'PUBLIC' && visibility !== 'UNLISTED') {
        throw new ContentError(
          'invalid_state',
          'Set the visibility to public before publishing',
          409,
        );
      }
      if (config.table === 'article' && String(row.content_md ?? '').trim() === '') {
        throw new ContentError('invalid_state', 'An article needs content before publishing', 409);
      }
      publishState = 'PUBLISHED';
      publishedAt = publishedAt ?? now;
      revisionAction = 'PUBLISHED';
      message = message ?? 'Published';
      break;
    }
    case 'schedule': {
      if (visibility !== 'PUBLIC' && visibility !== 'UNLISTED') {
        throw new ContentError(
          'invalid_state',
          'Set the visibility to public before scheduling',
          409,
        );
      }
      const when = options.scheduledFor ? new Date(options.scheduledFor) : null;
      if (!when || Number.isNaN(when.getTime())) {
        throw new ContentError('invalid_input', 'Scheduling needs a valid moment', 400);
      }
      if (when.getTime() <= now.getTime()) {
        throw new ContentError('invalid_input', 'A scheduled moment must be in the future', 400);
      }
      publishState = 'SCHEDULED';
      scheduledFor = when;
      publishedAt = null;
      revisionAction = 'SCHEDULED';
      message = message ?? `Scheduled for ${when.toISOString()}`;
      break;
    }
    case 'unpublish':
      publishState = 'UNPUBLISHED';
      scheduledFor = null;
      revisionAction = 'UNPUBLISHED';
      message = message ?? 'Unpublished';
      break;
    case 'archive':
      publishState = 'ARCHIVED';
      scheduledFor = null;
      revisionAction = 'ARCHIVED';
      message = message ?? 'Archived';
      break;
    case 'restore':
      if (current !== 'ARCHIVED') {
        throw new ContentError('invalid_state', 'Only archived records are restored', 409);
      }
      publishState = 'DRAFT';
      revisionAction = 'RESTORED';
      message = message ?? 'Restored from the archive as a draft';
      break;
    case 'review':
      publishState = 'IN_REVIEW';
      revisionAction = 'UPDATED';
      message = message ?? 'Sent for review';
      break;
    default:
      publishState = 'DRAFT';
      revisionAction = 'UPDATED';
      message = message ?? 'Returned to draft';
      break;
  }

  await db.query(
    `update ${config.table}
        set publish_state = $1, scheduled_for = $2, published_at = $3
      where id = $4`,
    [publishState, scheduledFor, publishedAt, id],
  );
  await writeRevision(db, entity, id, revisionAction, actor, message);
  await audit(db, ACTION_AUDIT[options.action] ?? 'CONTENT_UPDATED', entity, id, actor, {
    from: current,
    to: publishState,
  });

  return getContent(db, entity, id);
}

export async function deleteContent(
  db: SqlExecutor,
  entity: string,
  id: string,
  actor: ContentActor,
): Promise<void> {
  const config = configFor(entity);
  const result = await db.query(
    `select * from ${config.table} where id = $1 and deleted_at is null`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That record does not exist', 404);

  if (config.publishable && row.publish_state === 'PUBLISHED') {
    throw new ContentError(
      'invalid_state',
      'Unpublish or archive the record before deleting it',
      409,
    );
  }

  if (config.softDelete === false) {
    // The revision keeps the last state of a row that is about to disappear.
    await writeRevision(db, entity, id, 'DELETED', actor, 'Removed');
    await db.query(`delete from ${config.table} where id = $1`, [id]);
    await audit(db, 'CONTENT_DELETED', entity, id, actor);
    return;
  }

  await db.query(`update ${config.table} set deleted_at = now() where id = $1`, [id]);
  await writeRevision(db, entity, id, 'DELETED', actor, 'Moved to the trash');
  await audit(db, 'CONTENT_DELETED', entity, id, actor);
}

export async function restoreContent(
  db: SqlExecutor,
  entity: string,
  id: string,
  actor: ContentActor,
): Promise<ContentRow> {
  const config = configFor(entity);
  if (config.softDelete === false) {
    throw new ContentError('invalid_state', 'This record is removed rather than trashed', 409);
  }

  const result = await db.query(
    `update ${config.table} set deleted_at = null
      where id = $1 and deleted_at is not null returning id`,
    [id],
  );
  if (!result.rows[0]) throw new ContentError('not_found', 'That record is not in the trash', 404);

  await writeRevision(db, entity, id, 'RESTORED', actor, 'Restored from the trash');
  await audit(db, 'CONTENT_RESTORED', entity, id, actor);
  return getContent(db, entity, id);
}

export async function duplicateContent(
  db: SqlExecutor,
  entity: string,
  id: string,
  actor: ContentActor,
  options: { slug?: string } = {},
): Promise<ContentRow> {
  const config = configFor(entity);
  const result = await db.query(
    `select * from ${config.table} where id = $1 and deleted_at is null`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That record does not exist', 404);

  const columns: string[] = [];
  const values: unknown[] = [];

  for (const column of Object.values(config.columns)) {
    if (column === config.slugColumn) continue;
    if (column === config.parent?.column) continue;
    columns.push(column);
    values.push(row[column]);
  }

  if (config.slugColumn) {
    columns.push(config.slugColumn);
    values.push(options.slug ?? `${String(row[config.slugColumn])}-copy`);
  }

  // A page with a reserved kind cannot be duplicated as itself; the copy becomes a custom page.
  if (config.table === 'page') {
    columns.push('kind');
    values.push('CUSTOM');
  }

  if (config.parent) {
    columns.push(config.parent.column);
    values.push(row[config.parent.column]);
  }

  const placeholders = columns.map((_, index) => `$${index + 1}`);

  try {
    const inserted = await db.query(
      `insert into ${config.table} (${columns.join(', ')})
       values (${placeholders.join(', ')})
       returning *`,
      values,
    );
    const newRow = inserted.rows[0];
    if (!newRow) throw new ContentError('invalid_input', 'The copy was not created', 400);
    const newId = String(newRow.id);

    for (const relation of config.relations ?? []) {
      await db.query(
        `insert into ${relation.table} (${relation.localColumn}, ${relation.remoteColumn})
         select $1, ${relation.remoteColumn} from ${relation.table}
          where ${relation.localColumn} = $2
         on conflict do nothing`,
        [newId, id],
      );
    }

    await writeRevision(db, entity, newId, 'DUPLICATED', actor, `Copied from ${id}`);
    await audit(db, 'CONTENT_DUPLICATED', entity, newId, actor, { source: id });
    return getContent(db, entity, newId);
  } catch (error) {
    if (error instanceof ContentError) throw error;
    mapDatabaseError(error);
  }
}

export async function reorderContent(
  db: SqlExecutor,
  entity: string,
  ids: string[],
  actor: ContentActor,
): Promise<void> {
  const config = configFor(entity);
  const result = await db.query<{ id: string }>(
    `select id from ${config.table} where id = any($1::uuid[]) and deleted_at is null`,
    [ids],
  );
  if (result.rows.length !== new Set(ids).size) {
    throw new ContentError('not_found', 'Some records no longer exist', 404);
  }

  await db.query(
    `update ${config.table} t
        set display_order = ordered.position * 10
       from (select id, (ordinality - 1) as position
               from unnest($1::uuid[]) with ordinality as u(id, ordinality)) ordered
      where t.id = ordered.id`,
    [ids],
  );
  await audit(db, 'CONTENT_REORDERED', entity, null, actor, { count: ids.length });
}

/* -------------------------------------------------------------------------- revisions */

export async function listRevisions(
  db: SqlExecutor,
  entity: string,
  id: string,
): Promise<RevisionSummary[]> {
  const config = configFor(entity);
  const result = await db.query<{
    id: string;
    version: number;
    action: string;
    summary: string | null;
    publishState: string | null;
    editorEmail: string | null;
    createdAt: Date;
  }>(
    `select id, version, action, summary, publish_state as "publishState",
            editor_email as "editorEmail", created_at as "createdAt"
       from revision
      where entity_type = $1 and entity_id = $2
      order by version desc`,
    [config.table, id],
  );

  return result.rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function getRevision(
  db: SqlExecutor,
  entity: string,
  id: string,
  version: number,
): Promise<{
  version: number;
  action: string;
  summary: string | null;
  createdAt: string;
  snapshot: ContentRow;
}> {
  const config = configFor(entity);
  const result = await db.query<{
    version: number;
    action: string;
    summary: string | null;
    createdAt: Date;
    snapshot: ContentRow;
  }>(
    `select version, action, summary, created_at as "createdAt", snapshot
       from revision
      where entity_type = $1 and entity_id = $2 and version = $3`,
    [config.table, id, version],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That version does not exist', 404);

  return { ...row, createdAt: row.createdAt.toISOString() };
}

/**
 * Restores the content fields of a version. Publication state is deliberately not restored: a
 * record never becomes public by rolling back (§13, §84).
 */
export async function restoreRevision(
  db: SqlExecutor,
  entity: string,
  id: string,
  version: number,
  actor: ContentActor,
): Promise<ContentRow> {
  const config = configFor(entity);
  const revision = await getRevision(db, entity, id, version);

  const columns: string[] = [];
  const values: unknown[] = [];
  for (const column of new Set(Object.values(config.columns))) {
    if (!(column in revision.snapshot)) continue;
    columns.push(column);
    values.push(revision.snapshot[column]);
  }

  if (columns.length === 0) {
    throw new ContentError('invalid_input', 'That version has nothing to restore', 400);
  }

  const assignments = columns.map((column, index) => `${column} = $${index + 1}`);
  const result = await db.query(
    `update ${config.table} set ${assignments.join(', ')}
      where id = $${values.length + 1} and deleted_at is null
      returning id`,
    [...values, id],
  );
  if (!result.rows[0]) throw new ContentError('not_found', 'That record does not exist', 404);

  await writeRevision(db, entity, id, 'RESTORED', actor, `Restored version ${version}`);
  await audit(db, 'CONTENT_REVISION_RESTORED', entity, id, actor, { version });
  return getContent(db, entity, id);
}

/* --------------------------------------------------------------- scheduled publishing (§85) */

export interface PromotionResult {
  entity: ContentEntityKey;
  id: string;
}

/**
 * Turns due scheduled records into published ones. Reads already treat a due SCHEDULED record as
 * public (see the public repository gate), so this only tidies state and writes the record of
 * what happened; a failure leaves the row scheduled and reports nothing as published (§131).
 */
export async function publishDueContent(
  db: SqlExecutor,
  now = new Date(),
): Promise<PromotionResult[]> {
  const promoted: PromotionResult[] = [];

  for (const entity of publishableEntityKeys) {
    const config = contentEntities[entity];
    const result = await db.query<{ id: string }>(
      `update ${config.table}
          set publish_state = 'PUBLISHED', published_at = coalesce(published_at, scheduled_for),
              scheduled_for = null
        where publish_state = 'SCHEDULED' and scheduled_for is not null
          and scheduled_for <= $1 and deleted_at is null
        returning id`,
      [now],
    );

    for (const row of result.rows) {
      await writeRevision(
        db,
        entity,
        row.id,
        'AUTO_PUBLISHED',
        systemActor,
        'Scheduled moment reached',
      );
      await audit(db, 'CONTENT_AUTO_PUBLISHED', entity, row.id, systemActor);
      promoted.push({ entity, id: row.id });
    }
  }

  return promoted;
}

/** Counts by publish state, used by the dashboard and by the tests. */
export async function contentStateCounts(
  db: SqlExecutor,
): Promise<Record<string, Record<string, number>>> {
  const counts: Record<string, Record<string, number>> = {};

  for (const entity of publishableEntityKeys) {
    const config = contentEntities[entity];
    const result = await db.query<{ state: string; count: number }>(
      `select publish_state::text as state, count(*)::int as count
         from ${config.table} where deleted_at is null group by 1`,
    );
    counts[entity] = Object.fromEntries(result.rows.map((row) => [row.state, row.count]));
  }

  return counts;
}
