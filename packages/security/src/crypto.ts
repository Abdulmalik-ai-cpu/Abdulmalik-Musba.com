import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { SecurityNotConfiguredError, SecurityError } from './errors';

/** AES-256-GCM envelope used for secrets at rest, currently the TOTP seed (§36). */
export const ENCRYPTION_KEY_BYTES = 32;
const VERSION = 'v1';
const IV_BYTES = 12;

export function decodeEncryptionKey(
  value: string | undefined,
  setting = 'AUTH_ENCRYPTION_KEY',
): Buffer {
  if (!value || value.trim() === '') throw new SecurityNotConfiguredError(setting);

  const key = /^[0-9a-f]{64}$/i.test(value)
    ? Buffer.from(value, 'hex')
    : Buffer.from(value, 'base64');
  if (key.length !== ENCRYPTION_KEY_BYTES) {
    throw new SecurityNotConfiguredError(
      `${setting} (must decode to ${ENCRYPTION_KEY_BYTES} bytes)`,
    );
  }
  return key;
}

export function encodeEncryptionKey(key: Buffer): string {
  if (key.length !== ENCRYPTION_KEY_BYTES)
    throw new SecurityError('Invalid key length', 'invalid_key', 500);
  return key.toString('base64');
}

export function encryptString(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', new Uint8Array(key), new Uint8Array(iv));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function decryptString(payload: string, key: Buffer): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new SecurityError('Encrypted value is not readable', 'invalid_ciphertext', 500);
  }

  const [, iv, tag, ciphertext] = parts;
  const decipher = createDecipheriv(
    'aes-256-gcm',
    new Uint8Array(key),
    new Uint8Array(Buffer.from(iv ?? '', 'base64url')),
  );
  decipher.setAuthTag(new Uint8Array(Buffer.from(tag ?? '', 'base64url')));

  return Buffer.concat([
    decipher.update(new Uint8Array(Buffer.from(ciphertext ?? '', 'base64url'))),
    decipher.final(),
  ]).toString('utf8');
}
