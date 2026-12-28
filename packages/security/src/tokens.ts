import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Opaque tokens (§34): the client holds the token, the database holds only its hash. */
export function createOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Constant-time comparison of two hex digests. */
export function timingSafeEquals(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(new Uint8Array(a), new Uint8Array(b));
}

/**
 * Hashed identifier for logs and the attempt ledger (§120): the email or IP is never stored in
 * clear, only a keyed digest.
 */
export function hashIdentifier(value: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${value.trim().toLowerCase()}`, 'utf8').digest('hex');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
