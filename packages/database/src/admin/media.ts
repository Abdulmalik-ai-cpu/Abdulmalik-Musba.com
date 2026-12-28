import type { SqlExecutor } from '../sql';
import { recordAudit } from '../repositories/audit';
import { ContentError, type ContentActor } from './content-service';

/**
 * The media library and documents (§15, §16, §37). Metadata lives here; bytes live behind the
 * storage port in the application layer. Nothing in this module exposes a storage path to a
 * caller outside the server.
 */

/** Entities that may own a media link, and the column that points back at them (§19). */
export const mediaOwnerColumns = {
  person: 'person_id',
  organization: 'organization_id',
  education: 'education_id',
  experience: 'experience_id',
  research_project: 'research_project_id',
  project: 'project_id',
  publication: 'publication_id',
  achievement: 'achievement_id',
  article: 'article_id',
  skill: 'skill_id',
  timeline_entry: 'timeline_entry_id',
  role: 'role_id',
} as const;

export type MediaOwnerEntity = keyof typeof mediaOwnerColumns;

export interface MediaAsset {
  id: string;
  title: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  mediaKind: string;
  altText: string | null;
  caption: string | null;
  description: string | null;
  visibility: string;
  checksumSha256: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
  deletedAt: string | null;
}

interface MediaRow extends Omit<MediaAsset, 'createdAt' | 'deletedAt'> {
  createdAt: Date;
  deletedAt: Date | null;
}

const MEDIA_COLUMNS = `id, title, file_name as "fileName", mime_type as "mimeType",
  byte_size as "byteSize", media_kind as "mediaKind", alt_text as "altText", caption,
  description, visibility::text as visibility, checksum_sha256 as "checksumSha256",
  width, height, created_at as "createdAt", deleted_at as "deletedAt"`;

function mapMedia(row: MediaRow): MediaAsset {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export interface MediaListQuery {
  search?: string;
  kind?: string;
  visibility?: string;
  page?: number;
  pageSize?: number;
}

export async function listMedia(
  db: SqlExecutor,
  query: MediaListQuery = {},
): Promise<{ rows: MediaAsset[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(query.page ?? 1, 1);
  const pageSize = Math.min(Math.max(query.pageSize ?? 24, 1), 100);
  const where: string[] = ['deleted_at is null'];
  const values: unknown[] = [];

  if (query.kind) {
    values.push(query.kind);
    where.push(`media_kind = $${values.length}::media_kind`);
  }
  if (query.visibility) {
    values.push(query.visibility);
    where.push(`visibility = $${values.length}::visibility`);
  }
  if (query.search) {
    values.push(`%${query.search}%`);
    where.push(
      `(file_name ilike $${values.length} or title ilike $${values.length} or caption ilike $${values.length})`,
    );
  }

  const whereSql = `where ${where.join(' and ')}`;
  const total = await db.query<{ total: number }>(
    `select count(*)::int as total from media_asset ${whereSql}`,
    values,
  );
  const rows = await db.query<MediaRow>(
    `select ${MEDIA_COLUMNS} from media_asset ${whereSql}
      order by created_at desc
      limit $${values.length + 1} offset $${values.length + 2}`,
    [...values, pageSize, (page - 1) * pageSize],
  );

  return {
    rows: rows.rows.map(mapMedia),
    total: total.rows[0]?.total ?? 0,
    page,
    pageSize,
  };
}

export async function getMedia(db: SqlExecutor, id: string): Promise<MediaAsset> {
  const result = await db.query<MediaRow>(
    `select ${MEDIA_COLUMNS} from media_asset where id = $1`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That media asset does not exist', 404);
  return mapMedia(row);
}

export interface MediaStorageReference {
  bucket: string;
  path: string;
}

/** Server-only: the storage location never leaves the process. */
export async function getMediaStorageReference(
  db: SqlExecutor,
  id: string,
): Promise<MediaStorageReference | null> {
  const result = await db.query<{
    bucket: string;
    path: string;
    visibility: string;
    deletedAt: Date | null;
  }>(
    `select storage_bucket as bucket, storage_path as path, visibility::text as visibility,
            deleted_at as "deletedAt"
       from media_asset where id = $1`,
    [id],
  );
  const row = result.rows[0];
  if (!row || row.deletedAt) return null;
  return { bucket: row.bucket, path: row.path };
}

export interface NewMediaInput {
  title?: string | null;
  bucket: string;
  path: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  mediaKind: string;
  checksumSha256: string;
  visibility: string;
}

export async function createMedia(
  db: SqlExecutor,
  input: NewMediaInput,
  actor: ContentActor,
): Promise<MediaAsset> {
  const result = await db.query<MediaRow>(
    `insert into media_asset
       (title, storage_bucket, storage_path, file_name, mime_type, byte_size, media_kind,
        checksum_sha256, visibility)
     values ($1, $2, $3, $4, $5, $6, $7::media_kind, $8, $9::visibility)
     returning ${MEDIA_COLUMNS}`,
    [
      input.title ?? null,
      input.bucket,
      input.path,
      input.fileName,
      input.mimeType,
      input.byteSize,
      input.mediaKind,
      input.checksumSha256,
      input.visibility,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('invalid_input', 'The asset was not stored', 500);

  await recordAudit(db, {
    action: 'MEDIA_UPLOADED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'media_asset',
    entityId: row.id,
    metadata: { mimeType: row.mimeType, byteSize: row.byteSize, kind: row.mediaKind },
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });

  return mapMedia(row);
}

export async function updateMedia(
  db: SqlExecutor,
  id: string,
  input: Record<string, unknown>,
  actor: ContentActor,
): Promise<MediaAsset> {
  const columns: Record<string, string> = {
    title: 'title',
    altText: 'alt_text',
    caption: 'caption',
    description: 'description',
    visibility: 'visibility',
  };

  const assignments: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (!(key in input)) continue;
    assignments.push(
      column === 'visibility'
        ? `${column} = $${assignments.length + 1}::visibility`
        : `${column} = $${assignments.length + 1}`,
    );
    values.push(input[key]);
  }

  if (assignments.length === 0) {
    throw new ContentError('invalid_input', 'Nothing to save', 400);
  }

  const result = await db.query<MediaRow>(
    `update media_asset set ${assignments.join(', ')}
      where id = $${values.length + 1} and deleted_at is null
      returning ${MEDIA_COLUMNS}`,
    [...values, id],
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'That media asset does not exist', 404);

  await recordAudit(db, {
    action: 'MEDIA_UPDATED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'media_asset',
    entityId: id,
    metadata: { fields: Object.keys(input) },
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });

  return mapMedia(row);
}

export async function deleteMedia(db: SqlExecutor, id: string, actor: ContentActor): Promise<void> {
  const result = await db.query(
    `update media_asset set deleted_at = now() where id = $1 and deleted_at is null returning id`,
    [id],
  );
  if (!result.rows[0]) throw new ContentError('not_found', 'That media asset does not exist', 404);

  await recordAudit(db, {
    action: 'MEDIA_DELETED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'media_asset',
    entityId: id,
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });
}

export function isMediaOwnerEntity(value: string): value is MediaOwnerEntity {
  return Object.hasOwn(mediaOwnerColumns, value);
}

export async function linkMedia(
  db: SqlExecutor,
  input: { mediaId: string; ownerEntity: string; ownerId: string; role?: string },
  actor: ContentActor,
): Promise<string> {
  if (!isMediaOwnerEntity(input.ownerEntity)) {
    throw new ContentError('invalid_input', 'Unknown owner entity', 400);
  }
  const column = mediaOwnerColumns[input.ownerEntity];

  const result = await db.query<{ id: string }>(
    `insert into media_link (media_asset_id, ${column}, role)
     values ($1, $2, $3::media_role)
     on conflict do nothing
     returning id`,
    [input.mediaId, input.ownerId, input.role ?? 'GALLERY'],
  );

  await recordAudit(db, {
    action: 'MEDIA_LINKED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: input.ownerEntity,
    entityId: input.ownerId,
    metadata: { mediaId: input.mediaId },
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });

  return result.rows[0]?.id ?? '';
}

export async function unlinkMedia(
  db: SqlExecutor,
  linkId: string,
  actor: ContentActor,
): Promise<void> {
  const result = await db.query(`delete from media_link where id = $1 returning media_asset_id`, [
    linkId,
  ]);
  if (!result.rows[0]) throw new ContentError('not_found', 'That link does not exist', 404);

  await recordAudit(db, {
    action: 'MEDIA_UNLINKED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'media_link',
    entityId: linkId,
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });
}

export async function listMediaLinks(
  db: SqlExecutor,
  ownerEntity: string,
  ownerId: string,
): Promise<{ id: string; mediaId: string; role: string; fileName: string }[]> {
  if (!isMediaOwnerEntity(ownerEntity)) {
    throw new ContentError('invalid_input', 'Unknown owner entity', 400);
  }
  const column = mediaOwnerColumns[ownerEntity];
  const result = await db.query<{ id: string; mediaId: string; role: string; fileName: string }>(
    `select l.id, l.media_asset_id as "mediaId", l.role::text as role, m.file_name as "fileName"
       from media_link l
       join media_asset m on m.id = l.media_asset_id and m.deleted_at is null
      where l.${column} = $1
      order by l.display_order, l.created_at`,
    [ownerId],
  );
  return result.rows;
}
