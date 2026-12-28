/**
 * Log and audit redaction (§120). Logs must not carry passwords, tokens, secrets or private
 * document content, so anything written through these helpers is stripped before it is stored
 * or printed.
 */
const SENSITIVE_KEY =
  /(pass(word|phrase)?|secret|token|authorization|cookie|api[_-]?key|credential|private[_-]?key|session)/i;

const URL_CREDENTIALS = /(\w+:\/\/)[^\s/@]+:[^\s/@]+@/g;

export interface RedactOptions {
  maxDepth?: number;
  maxArrayLength?: number;
  replacement?: string;
}

const DEFAULTS = {
  maxDepth: 4,
  maxArrayLength: 20,
  replacement: '[redacted]',
} as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Removes credentials embedded in a connection string or URL (`postgres://user:pw@host`). */
export function stripUrlCredentials(text: string): string {
  return text.replace(URL_CREDENTIALS, '$1[redacted]@');
}

export function redactValue(value: unknown, options: RedactOptions = {}): unknown {
  return walk(value, { ...DEFAULTS, ...options }, 0);
}

function walk(value: unknown, options: Required<RedactOptions>, depth: number): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return stripUrlCredentials(value.length > 2048 ? `${value.slice(0, 2048)}…` : value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') return value;

  if (typeof value === 'bigint') return value.toString();

  if (value instanceof Date) return value.toISOString();

  if (value instanceof Error) {
    return { name: value.name, message: stripUrlCredentials(value.message) };
  }

  if (depth >= options.maxDepth) return options.replacement;

  if (Array.isArray(value)) {
    const items = value
      .slice(0, options.maxArrayLength)
      .map((item) => walk(item, options, depth + 1));
    if (value.length > options.maxArrayLength)
      items.push(`…${value.length - options.maxArrayLength} more`);
    return items;
  }

  if (isPlainObject(value)) {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      output[key] = SENSITIVE_KEY.test(key) ? options.replacement : walk(entry, options, depth + 1);
    }
    return output;
  }

  return options.replacement;
}

/** Redacts a record destined for the audit log or an application log. */
export function redactRecord(
  input: Record<string, unknown>,
  options: RedactOptions = {},
): Record<string, unknown> {
  return walk(input, { ...DEFAULTS, ...options }, 0) as Record<string, unknown>;
}

/** Safe one-line description of a failure: type, message, no values, no credentials. */
export function describeError(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: stripUrlCredentials(error.message) };
  }
  return { name: 'Error', message: stripUrlCredentials(String(error)) };
}
