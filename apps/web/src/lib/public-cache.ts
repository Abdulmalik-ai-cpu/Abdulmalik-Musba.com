import 'server-only';

import { revalidatePath, revalidateTag, unstable_cache } from 'next/cache';

/**
 * The one public-content cache tag (§54, §83). Every public read that can become stale uses it;
 * every successful publish, unpublish, update or configuration write invalidates it.
 */
export const PUBLIC_CONTENT_TAG = 'public-content';

/** Tags expire as a safety net, but an admin write invalidates them immediately. */
const PUBLIC_CONTENT_TTL_SECONDS = 60;

export function cachedPublic<TArgs extends unknown[], TResult>(
  keyParts: string[],
  load: (...args: TArgs) => Promise<TResult>,
): (...args: TArgs) => Promise<TResult> {
  const cached = unstable_cache(load, keyParts, {
    tags: [PUBLIC_CONTENT_TAG],
    revalidate: PUBLIC_CONTENT_TTL_SECONDS,
  });

  return async (...args: TArgs): Promise<TResult> => {
    try {
      return await cached(...args);
    } catch (error) {
      // Unit tests and CLI-like callers have no Next incremental-cache store. Read directly
      // rather than turning a missing cache into an outage; production always has the store.
      if (error instanceof Error && error.message.includes('incrementalCache missing')) {
        return load(...args);
      }
      throw error;
    }
  };
}

/**
 * Called after a write that can affect the public site. `revalidateTag` clears every data-cache
 * entry carrying the tag; `revalidatePath('/', 'layout')` clears rendered public shells as well,
 * so an unpublished record cannot be served from an earlier render.
 */
export function revalidatePublicContent(): void {
  revalidateTag(PUBLIC_CONTENT_TAG);
  revalidatePath('/', 'layout');
}
