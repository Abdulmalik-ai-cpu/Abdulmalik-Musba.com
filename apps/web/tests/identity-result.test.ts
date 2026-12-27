import { DatabaseNotConfiguredError } from '@portfolio/database';
import { describe, expect, it } from 'vitest';
import { classifyIdentityError } from '../src/lib/identity-result';

describe('classifyIdentityError', () => {
  it('separates a missing configuration from an outage', () => {
    expect(classifyIdentityError(new DatabaseNotConfiguredError('DATABASE_URL is missing'))).toBe(
      'not-configured',
    );
  });

  it('treats every other failure as an outage', () => {
    expect(classifyIdentityError(new Error('connect ECONNREFUSED 127.0.0.1:5432'))).toBe(
      'unavailable',
    );
    expect(classifyIdentityError(new Error('relation "person" does not exist'))).toBe(
      'unavailable',
    );
    expect(classifyIdentityError('boom')).toBe('unavailable');
  });
});
