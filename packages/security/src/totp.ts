import { createHmac, randomBytes } from 'node:crypto';

/**
 * RFC 6238 time-based one-time passwords (§34 MFA). Implemented directly so the second factor
 * does not depend on a third-party service being reachable at login time.
 */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(text: string): Uint8Array {
  const normalized = text.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return new Uint8Array(output);
}

/** 160-bit secret, the size RFC 4226 recommends for HMAC-SHA1. */
export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(new Uint8Array(randomBytes(byteLength)));
}

export function totpCounterAt(seconds: number): number {
  return Math.floor(seconds / TOTP_PERIOD_SECONDS);
}

export function totpCodeForCounter(
  secretBase32: string,
  counter: number,
  digits = TOTP_DIGITS,
): string {
  const key = base32Decode(secretBase32);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));

  const digest = createHmac('sha1', new Uint8Array(key)).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);

  return (binary % 10 ** digits).toString().padStart(digits, '0');
}

export function totpCode(
  secretBase32: string,
  atSeconds: number,
  digits = TOTP_DIGITS,
): string {
  return totpCodeForCounter(secretBase32, totpCounterAt(atSeconds), digits);
}

export interface TotpVerification {
  valid: boolean;
  counter?: number;
}

/**
 * Verifies a code inside a drift window. The accepted counter is returned so the caller can
 * reject a replay of the same code (§34).
 */
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  options: { at?: number; window?: number; digits?: number } = {},
): TotpVerification {
  const at = options.at ?? Math.floor(Date.now() / 1000);
  const window = options.window ?? 1;
  const digits = options.digits ?? TOTP_DIGITS;
  const candidate = code.replace(/\s/g, '');

  if (!new RegExp(`^\\d{${digits}}$`).test(candidate)) return { valid: false };

  const current = totpCounterAt(at);
  for (let offset = -window; offset <= window; offset += 1) {
    const counter = current + offset;
    if (totpCodeForCounter(secretBase32, counter, digits) === candidate) {
      return { valid: true, counter };
    }
  }

  return { valid: false };
}

export function buildOtpauthUri(input: {
  secret: string;
  accountName: string;
  issuer: string;
  digits?: number;
  period?: number;
}): string {
  const label = `${input.issuer}:${input.accountName}`;
  const parameters = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: String(input.digits ?? TOTP_DIGITS),
    period: String(input.period ?? TOTP_PERIOD_SECONDS),
  });

  return `otpauth://totp/${encodeURIComponent(label)}?${parameters.toString()}`;
}
