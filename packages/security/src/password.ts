import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { ValidationFailureError } from './errors';

/**
 * Password storage (§34, §36). scrypt is deliberately slow and memory-hard; the parameters are
 * stored with the hash so they can be raised later without invalidating existing passwords.
 */
export interface ScryptParameters {
  cost: number;
  blockSize: number;
  parallelism: number;
  keyLength: number;
}

export const CURRENT_SCRYPT_PARAMETERS: ScryptParameters = {
  cost: 16_384,
  blockSize: 8,
  parallelism: 1,
  keyLength: 64,
};

const SALT_BYTES = 16;
const PREFIX = 'scrypt';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 200;

/** Refusals that are far too common to be accepted on an internet-facing login (§34). */
const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'passw0rd',
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  'qwertyuiop',
  'letmein123',
  'iloveyou123',
  'adminadmin',
  'welcome123',
  'changeme123',
  'administrator',
]);

function deriveKey(password: string, salt: Buffer, parameters: ScryptParameters): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFKC'),
      salt,
      parameters.keyLength,
      {
        N: parameters.cost,
        r: parameters.blockSize,
        p: parameters.parallelism,
        maxmem: 128 * parameters.cost * parameters.blockSize * 2,
      },
      (error, derived) => (error ? reject(error) : resolve(derived as Buffer)),
    );
  });
}

/** Problems with a proposed password. Empty array means it is acceptable. */
export function checkPasswordPolicy(
  password: string,
  options: { email?: string; minLength?: number } = {},
): string[] {
  const minimum = options.minLength ?? PASSWORD_MIN_LENGTH;
  const problems: string[] = [];

  if (password.length < minimum) problems.push(`Use at least ${minimum} characters.`);
  if (password.length > PASSWORD_MAX_LENGTH) {
    problems.push(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  }
  if (password.trim().length === 0) problems.push('The password cannot be blank.');

  const lowered = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lowered)) problems.push('This password is too common.');

  const local = options.email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 3 && lowered.includes(local)) {
    problems.push('The password cannot contain your email address.');
  }

  if (/^(.)\1+$/.test(password)) problems.push('The password cannot be one repeated character.');

  return problems;
}

export function assertPasswordPolicy(
  password: string,
  options: { email?: string; minLength?: number } = {},
): void {
  const problems = checkPasswordPolicy(password, options);
  if (problems.length > 0) throw new ValidationFailureError(problems, 'weak_password');
}

export async function hashPassword(
  password: string,
  parameters: ScryptParameters = CURRENT_SCRYPT_PARAMETERS,
): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const derived = await deriveKey(password, salt, parameters);

  return [
    PREFIX,
    parameters.cost,
    parameters.blockSize,
    parameters.parallelism,
    salt.toString('base64'),
    derived.toString('base64'),
  ].join('$');
}

function parseHash(
  stored: string,
): { parameters: ScryptParameters; salt: Buffer; hash: Buffer } | null {
  const parts = stored.split('$');
  if (parts.length !== 6) return null;
  const [prefix, cost, blockSize, parallelism, salt, hash] = parts;
  if (prefix !== PREFIX) return null;

  const parsed: ScryptParameters = {
    cost: Number(cost),
    blockSize: Number(blockSize),
    parallelism: Number(parallelism),
    keyLength: Buffer.from(hash ?? '', 'base64').length,
  };

  if (
    !Number.isInteger(parsed.cost) ||
    !Number.isInteger(parsed.blockSize) ||
    !Number.isInteger(parsed.parallelism) ||
    parsed.cost <= 0 ||
    parsed.blockSize <= 0 ||
    parsed.parallelism <= 0 ||
    parsed.keyLength === 0
  ) {
    return null;
  }

  return {
    parameters: parsed,
    salt: Buffer.from(salt ?? '', 'base64'),
    hash: Buffer.from(hash ?? '', 'base64'),
  };
}

/** Verifies a password against a stored hash. A malformed hash never verifies (§131). */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  const parsed = parseHash(stored);
  if (!parsed) return { valid: false, needsRehash: false };
  if (password.length > PASSWORD_MAX_LENGTH) return { valid: false, needsRehash: false };

  const derived = await deriveKey(password, parsed.salt, parsed.parameters);
  const valid =
    derived.length === parsed.hash.length &&
    timingSafeEqual(new Uint8Array(derived), new Uint8Array(parsed.hash));

  const needsRehash =
    parsed.parameters.cost < CURRENT_SCRYPT_PARAMETERS.cost ||
    parsed.parameters.keyLength < CURRENT_SCRYPT_PARAMETERS.keyLength;

  return { valid, needsRehash: valid && needsRehash };
}
