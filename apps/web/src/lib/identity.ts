import 'server-only';

import { getServerEnv } from '@portfolio/config';
import {
  DatabaseNotConfiguredError,
  getCanonicalIdentity,
  getDefaultPool,
} from '@portfolio/database';
import type { CanonicalIdentity, MediaReference } from '@portfolio/domain';
import { buildPublicStorageUrl } from '@portfolio/utilities';
import { cache } from 'react';

export interface IdentityLoadResult {
  identity: CanonicalIdentity | null;
  databaseReady: boolean;
}

/**
 * Loads the canonical identity once per request. Every surface reads identity through this
 * function; nothing is hardcoded in components (§8, §82).
 */
export const loadIdentity = cache(async (): Promise<IdentityLoadResult> => {
  try {
    const identity = await getCanonicalIdentity(getDefaultPool());
    return { identity, databaseReady: true };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return { identity: null, databaseReady: false };
    }
    throw error;
  }
});

/**
 * Resolves stored media through the storage seam (§60). Returns null when the storage provider
 * is not configured, so the UI never renders a broken image.
 */
export function resolvePublicMediaUrl(media: MediaReference): string | null {
  const supabaseUrl = getServerEnv().NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return null;

  return buildPublicStorageUrl(
    `${supabaseUrl.replace(/\/+$/, '')}/storage/v1`,
    media.bucket,
    media.path,
  );
}
