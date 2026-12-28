import { describe, expect, it } from 'vitest';
import { describeError, redactRecord, redactValue, stripUrlCredentials } from '../src/redact';

describe('redaction', () => {
  it('removes values under sensitive keys at any depth', () => {
    const result = redactRecord({
      email: 'owner@example.com',
      password: 'hunter2',
      nested: { sessionToken: 'abc', apiKey: 'k', keep: 'visible' },
      list: [{ secret: 's' }],
    });

    expect(result).toEqual({
      email: 'owner@example.com',
      password: '[redacted]',
      nested: { sessionToken: '[redacted]', apiKey: '[redacted]', keep: 'visible' },
      list: [{ secret: '[redacted]' }],
    });
  });

  it('strips credentials embedded in connection strings', () => {
    expect(stripUrlCredentials('connect postgres://portfolio:s3cret@127.0.0.1:5432/db')).toBe(
      'connect postgres://[redacted]@127.0.0.1:5432/db',
    );
  });

  it('truncates deep structures instead of recursing without bound', () => {
    const deep = { a: { b: { c: { d: { e: 'value' } } } } };
    expect(redactValue(deep, { maxDepth: 2 })).toEqual({
      a: { b: '[redacted]' },
    });
  });

  it('caps long arrays', () => {
    const result = redactValue([1, 2, 3, 4, 5], { maxArrayLength: 2 });
    expect(result).toEqual([1, 2, '…3 more']);
  });

  it('keeps error names and messages but no secrets in them', () => {
    expect(describeError(new TypeError('bad url postgres://u:p@h/db'))).toEqual({
      name: 'TypeError',
      message: 'bad url postgres://[redacted]@h/db',
    });
    expect(describeError('plain failure')).toEqual({ name: 'Error', message: 'plain failure' });
  });
});
