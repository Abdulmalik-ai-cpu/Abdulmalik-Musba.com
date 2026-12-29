import 'server-only';

import { getCanonicalIdentity, getDefaultPool } from '@portfolio/database';
import type { MediaReference } from '@portfolio/domain';
import { cachedPublic } from '@/lib/public-cache';
import { classifyIdentityError, type IdentityLoadResult } from '@/lib/identity-result';
import { publicMediaUrl } from '@/lib/media';

/**
 * Loads the canonical identity once per request. Every surface reads identity through this
 * function; nothing is hardcoded in components (§8, §82).
 */
export const loadIdentity = cachedPublic(
  ['public-identity'],
  async (): Promise<IdentityLoadResult> => {
    try {
      return { status: 'ready', identity: await getCanonicalIdentity(getDefaultPool()) };
    } catch (error) {
      const status = classifyIdentityError(error);
      if (status === 'unavailable') {
        console.error('[identity] content source unavailable', error);
      }
      return { status };
    }
  },
);

/**
 * Public media is addressed by asset id only (§16, §37, §52). The storage bucket and path stay on
 * the server, so a page cannot leak a private directory and a renamed object cannot break a link.
 */
export function resolvePublicMediaUrl(media: MediaReference): string {
  return publicMediaUrl(media.id);
}
