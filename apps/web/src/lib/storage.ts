import { getServerEnv } from '@portfolio/config';
import { storageFromConfig, type StoragePort } from '@portfolio/storage';
import path from 'node:path';

/** One storage instance per process, rooted where the environment says (§15, §60). */
let cached: StoragePort | null = null;

export function getStorage(): { storage: StoragePort; bucket: string; root: string } {
  const env = getServerEnv();
  const root = path.isAbsolute(env.STORAGE_LOCAL_ROOT)
    ? env.STORAGE_LOCAL_ROOT
    : path.resolve(process.cwd(), env.STORAGE_LOCAL_ROOT);

  cached ??= storageFromConfig({ root, bucket: env.STORAGE_BUCKET });
  return { storage: cached, bucket: env.STORAGE_BUCKET, root };
}
