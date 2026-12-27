import 'server-only';

import { getServerEnv } from '@portfolio/config';
import { getCanonicalIdentity, getDefaultPool } from '@portfolio/database';
import type { MediaReference } from '@portfolio/domain';
import { buildPublicStorageUrl } from '@portfolio/utilities';
import { cache } from 'react';
import { classifyIdentityError, type IdentityLoadResult } from '@/lib/identity-result';

/**
 * Loads the canonical identity once per request. Every surface reads identity through this
 * function; nothing is hardcoded in components (§8, §82).
 */
export const loadIdentity = cache(async (): Promise<IdentityLoadResult> => {
  try {
    return { status: 'ready', identity: await getCanonicalIdentity(getDefaultPool()) };
  } catch (error) {
    const status = classifyIdentityError(error);
    if (status === 'unavailable') {
      console.error('[identity] content source unavailable', error);
    }
    return { status };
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
