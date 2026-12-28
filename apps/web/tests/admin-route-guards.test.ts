import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ADMIN_API_ROOT = path.resolve(import.meta.dirname, '../src/app/api/v1/admin');

/** Endpoints that must work before a session exists. Everything else needs a guard. */
const PUBLIC_ENDPOINTS = new Set([
  'auth/login/route.ts',
  'auth/mfa/route.ts',
  'auth/logout/route.ts',
  'auth/recovery/route.ts',
]);

const UNSAFE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

function routeFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return entry === 'route.ts' ? [full] : [];
  });
}

const files = routeFiles(ADMIN_API_ROOT).map((full) => ({
  relative: path.relative(ADMIN_API_ROOT, full).split(path.sep).join('/'),
  source: readFileSync(full, 'utf8'),
}));

/**
 * §35, §57: no admin API may answer without authentication and authorization. This test reads the
 * route tree so a new handler cannot be added without the guard.
 */
describe('admin API authorization', () => {
  it('finds the administrative routes', () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  it('guards every non-public handler with a session and permission check', () => {
    for (const file of files) {
      if (PUBLIC_ENDPOINTS.has(file.relative)) continue;

      const handlers =
        file.source.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) ?? [];
      const guards = file.source.match(/authorizeAdminRequest\(/g) ?? [];

      expect(handlers.length, `${file.relative} exports no handler`).toBeGreaterThan(0);
      expect(guards.length, `${file.relative} is missing a guard`).toBeGreaterThanOrEqual(
        handlers.length,
      );
    }
  });

  it('rejects cross-site state changes on every mutating handler', () => {
    for (const file of files) {
      const mutates = UNSAFE_METHODS.some((method) =>
        new RegExp(`export async function ${method}\\b`).test(file.source),
      );
      if (!mutates) continue;

      expect(file.source, `${file.relative} does not verify the request origin`).toContain(
        'assertRequestOrigin(',
      );
    }
  });

  it('never reads the session cookie from the request body or a query parameter', () => {
    for (const file of files) {
      expect(file.source).not.toMatch(/searchParams\.get\(['"]token/);
      expect(file.source).not.toMatch(/body\.token\b(?!\w)/);
    }
  });
});

describe('public endpoints stay public for a reason', () => {
  it('are exactly the four pre-session endpoints', () => {
    const unguarded = files
      .filter((file) => !/authorizeAdminRequest\(/.test(file.source))
      .map((file) => file.relative)
      .sort();

    expect(unguarded).toEqual([...PUBLIC_ENDPOINTS].sort());
  });
});
