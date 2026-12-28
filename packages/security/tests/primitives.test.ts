import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  assertPasswordPolicy,
  checkPasswordPolicy,
  hashPassword,
  verifyPassword,
} from '../src/password';
import { createOpaqueToken, hashIdentifier, hashToken, timingSafeEquals } from '../src/tokens';
import {
  decodeEncryptionKey,
  decryptString,
  encodeEncryptionKey,
  encryptString,
} from '../src/crypto';
import { assertCan, can, permissionValues } from '../src/policy';
import { isSameOriginRequest, assertSameOrigin } from '../src/csrf';
import { base32Decode, base32Encode, totpCodeForCounter, verifyTotpCode } from '../src/totp';
import { AuthenticationError } from '../src/errors';

describe('password storage', () => {
  it('verifies the right password and rejects the wrong one', async () => {
    const hash = await hashPassword('correct horse battery staple');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('correct horse battery staple', hash)).toEqual({
      valid: true,
      needsRehash: false,
    });
    expect((await verifyPassword('wrong horse battery staple', hash)).valid).toBe(false);
  });

  it('never verifies against a malformed or empty hash', async () => {
    for (const stored of ['', 'plain-text', 'scrypt$1$2$3', 'bcrypt$16384$8$1$aa$bb']) {
      expect(await verifyPassword('anything', stored)).toEqual({
        valid: false,
        needsRehash: false,
      });
    }
  });

  it('flags hashes produced with weaker parameters for rehashing', async () => {
    const weak = await hashPassword('correct horse battery staple', {
      cost: 4096,
      blockSize: 8,
      parallelism: 1,
      keyLength: 64,
    });
    expect(await verifyPassword('correct horse battery staple', weak)).toEqual({
      valid: true,
      needsRehash: true,
    });
  });

  it('enforces the password policy', () => {
    expect(checkPasswordPolicy('short')).not.toHaveLength(0);
    expect(checkPasswordPolicy('password123')).toContain('This password is too common.');
    expect(checkPasswordPolicy('aaaaaaaaaaaa')).not.toHaveLength(0);
    expect(
      checkPasswordPolicy('owner-name-2026!', { email: 'owner-name@example.com' }),
    ).not.toHaveLength(0);
    expect(checkPasswordPolicy('a-long-and-uncommon-passphrase')).toEqual([]);
    expect(() => assertPasswordPolicy('tiny')).toThrow(/at least/i);
  });
});

describe('opaque tokens', () => {
  it('hashes deterministically and compares in constant time', () => {
    const token = createOpaqueToken();
    expect(hashToken(token)).toHaveLength(64);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(timingSafeEquals(hashToken(token), hashToken(token))).toBe(true);
    expect(timingSafeEquals(hashToken(token), hashToken(createOpaqueToken()))).toBe(false);
    expect(timingSafeEquals('abc', 'abcd')).toBe(false);
  });

  it('hashes identifiers case-insensitively under a salt', () => {
    expect(hashIdentifier(' Owner@Example.com ', 's')).toBe(
      hashIdentifier('owner@example.com', 's'),
    );
    expect(hashIdentifier('owner@example.com', 's')).not.toBe(
      hashIdentifier('owner@example.com', 't'),
    );
    expect(hashIdentifier('203.0.113.5', 's')).not.toContain('203.0.113.5');
  });
});

describe('secret envelope', () => {
  it('round-trips a secret and detects tampering', () => {
    const key = randomBytes(32);
    const payload = encryptString('JBSWY3DPEHPK3PXP', key);
    expect(payload).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptString(payload, key)).toBe('JBSWY3DPEHPK3PXP');

    const parts = payload.split('.');
    const tampered = [parts[0], parts[1], parts[2], `${parts[3]!.slice(0, -2)}AA`].join('.');
    expect(() => decryptString(tampered, key)).toThrow();
    expect(() => decryptString(payload, randomBytes(32))).toThrow();
  });

  it('rejects keys that are not 32 bytes', () => {
    const key = randomBytes(32);
    expect(decodeEncryptionKey(encodeEncryptionKey(key))).toHaveLength(32);
    expect(decodeEncryptionKey(key.toString('hex'))).toHaveLength(32);
    expect(() => decodeEncryptionKey(undefined)).toThrow(/not configured/);
    expect(() => decodeEncryptionKey(Buffer.alloc(16).toString('base64'))).toThrow(
      /not configured/,
    );
  });
});

describe('authorization', () => {
  it('grants the Super Admin every declared permission', () => {
    for (const permission of permissionValues) {
      expect(can('SUPER_ADMIN', permission)).toBe(true);
    }
  });

  it('refuses unknown roles rather than defaulting to allow', () => {
    expect(can('EDITOR' as never, 'admin.access')).toBe(false);
    expect(() => assertCan('EDITOR' as never, 'admin.access')).toThrow(/cannot/);
  });
});

describe('origin checks', () => {
  it('accepts the serving host and the configured site URL', () => {
    expect(
      isSameOriginRequest({ origin: 'https://portfolio.example', host: 'portfolio.example' }),
    ).toBe(true);
    expect(
      isSameOriginRequest({
        origin: 'https://www.example',
        forwardedHost: 'www.example, proxy.internal',
      }),
    ).toBe(true);
    expect(
      isSameOriginRequest({
        origin: 'https://portfolio.example',
        host: 'internal:3000',
        siteUrl: 'https://portfolio.example',
      }),
    ).toBe(true);
  });

  it('refuses a missing or foreign origin', () => {
    expect(isSameOriginRequest({ origin: null, host: 'portfolio.example' })).toBe(false);
    expect(isSameOriginRequest({ origin: 'https://evil.example', host: 'portfolio.example' })).toBe(
      false,
    );
    expect(isSameOriginRequest({ origin: 'not-a-url', host: 'portfolio.example' })).toBe(false);
    expect(() =>
      assertSameOrigin({ origin: 'https://evil.example', host: 'portfolio.example' }),
    ).toThrow(/origin/i);
  });
});

describe('TOTP', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));

  it('matches the RFC 6238 SHA-1 test vectors', () => {
    const vectors: Array<[number, string]> = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];

    for (const [at, expected] of vectors) {
      const counter = Math.floor(at / 30);
      expect(totpCodeForCounter(secret, counter, 8)).toBe(expected);
    }
  });

  it('round-trips base32 and rejects invalid characters', () => {
    const bytes = randomBytes(20);
    expect(Array.from(base32Decode(base32Encode(bytes)))).toEqual(Array.from(bytes));
    expect(() => base32Decode('not-base32!')).toThrow(/Invalid base32/);
  });

  it('accepts a code inside the drift window and reports the counter', () => {
    const at = 1_700_000_000;
    const code = totpCodeForCounter(secret, Math.floor(at / 30));
    expect(verifyTotpCode(secret, code, { at })).toEqual({
      valid: true,
      counter: Math.floor(at / 30),
    });
    expect(verifyTotpCode(secret, code, { at: at + 30 })).toEqual({
      valid: true,
      counter: Math.floor(at / 30),
    });
    expect(verifyTotpCode(secret, code, { at: at + 300 }).valid).toBe(false);
    expect(verifyTotpCode(secret, 'abcdef', { at }).valid).toBe(false);
    expect(verifyTotpCode(secret, '12345', { at }).valid).toBe(false);
  });
});

describe('error taxonomy', () => {
  it('carries an HTTP status and a machine code', () => {
    const error = new AuthenticationError();
    expect(error.status).toBe(401);
    expect(error.code).toBe('authentication_required');
  });
});
