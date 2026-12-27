import { DatabaseNotConfiguredError } from '@portfolio/database';
import type { CanonicalIdentity } from '@portfolio/domain';

/**
 * Outcome of reading the content source on a public surface. A configured but failing database is
 * reported as `unavailable` so pages can state the truth instead of crashing (§131).
 */
export type IdentityLoadResult =
  | { status: 'ready'; identity: CanonicalIdentity | null }
  | { status: 'not-configured' }
  | { status: 'unavailable' };

export function classifyIdentityError(error: unknown): 'not-configured' | 'unavailable' {
  return error instanceof DatabaseNotConfiguredError ? 'not-configured' : 'unavailable';
}
