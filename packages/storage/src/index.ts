import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Storage port (§31, §60). The platform writes bytes through this interface, never through a
 * vendor SDK, so the provider can change without touching the media code. The local driver is
 * the first implementation; a Supabase driver slots in beside it when the project exists (D2).
 */
export interface StorageObject {
  bucket: string;
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StoredObject {
  body: Buffer;
  contentType: string | null;
}

export interface StoragePort {
  put(object: StorageObject): Promise<void>;
  read(bucket: string, key: string): Promise<StoredObject | null>;
  remove(bucket: string, key: string): Promise<void>;
  exists(bucket: string, key: string): Promise<boolean>;
}

export type StorageErrorCode = 'invalid_key' | 'invalid_bucket' | 'write_failed';

export class StorageError extends Error {
  constructor(
    readonly code: StorageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

const BUCKET_PATTERN = /^[a-z0-9-]{3,40}$/;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,400}$/;

export function assertBucket(bucket: string): void {
  if (!BUCKET_PATTERN.test(bucket)) {
    throw new StorageError('invalid_bucket', 'Buckets are lower-case letters, digits and hyphens');
  }
}

export function assertKey(key: string): void {
  if (!KEY_PATTERN.test(key) || key.includes('..') || key.startsWith('/')) {
    throw new StorageError('invalid_key', 'Storage keys are relative paths without traversal');
  }
}

/**
 * File names never reach the filesystem. The key is generated from the date and a random UUID,
 * so the stored name cannot be guessed or used to break out of the bucket directory (§16, §37).
 */
export function buildObjectKey(originalName: string, now = new Date()): string {
  const extension = path
    .extname(originalName)
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '');
  const prefix = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${prefix}/${randomUUID()}${extension}`;
}

export function sha256(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

/** Local filesystem driver. Writes atomically so a crash cannot leave a half file behind. */
export function createLocalStorage(rootDirectory: string): StoragePort {
  const bucketPath = (bucket: string): string => {
    assertBucket(bucket);
    return path.join(rootDirectory, bucket);
  };

  const objectPath = (bucket: string, key: string): string => {
    assertKey(key);
    const base = bucketPath(bucket);
    const target = path.resolve(base, key);
    if (!target.startsWith(path.resolve(base) + path.sep)) {
      throw new StorageError('invalid_key', 'Storage key escapes the bucket');
    }
    return target;
  };

  return {
    async put({ bucket, key, body, contentType }) {
      const target = objectPath(bucket, key);
      await mkdir(path.dirname(target), { recursive: true });
      const temporary = `${target}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, body);
        await rename(temporary, target);
      } catch {
        await rm(temporary, { force: true });
        throw new StorageError('write_failed', 'The object could not be written');
      }
      await writeFile(`${target}.meta`, contentType, 'utf8');
    },

    async read(bucket, key) {
      const target = objectPath(bucket, key);
      if (!existsSync(target)) return null;
      const body = await readFile(target);
      let contentType: string | null = null;
      try {
        contentType = (await readFile(`${target}.meta`, 'utf8')).trim() || null;
      } catch {
        contentType = null;
      }
      return { body, contentType };
    },

    async remove(bucket, key) {
      const target = objectPath(bucket, key);
      await rm(target, { force: true });
      await rm(`${target}.meta`, { force: true });
    },

    async exists(bucket, key) {
      return existsSync(objectPath(bucket, key));
    },
  };
}

/** Where the media bytes live. Configured once; the port never reads the environment itself. */
export interface StorageConfiguration {
  root: string;
  bucket: string;
}

export function storageFromConfig(config: StorageConfiguration): StoragePort {
  assertBucket(config.bucket);
  return createLocalStorage(config.root);
}
