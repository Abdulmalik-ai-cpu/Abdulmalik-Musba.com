import { publicCopy } from '@/lib/public-copy';
import { EmptyState } from './primitives';

/** Shown when the content source cannot be read (§79): no stale or invented content instead. */
export function ContentUnavailable() {
  return (
    <EmptyState
      heading={publicCopy.errors.unavailableHeading}
      body={publicCopy.errors.unavailableBody}
    />
  );
}

export function NotConnected() {
  return (
    <EmptyState
      heading={publicCopy.errors.noIdentityHeading}
      body={publicCopy.errors.noIdentityBody}
    />
  );
}

export function NoIdentity() {
  return (
    <EmptyState
      heading={publicCopy.errors.emptyIdentityHeading}
      body={publicCopy.errors.emptyIdentityBody}
    />
  );
}
