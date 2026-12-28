import path from 'node:path';
import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://portfolio:portfolio@127.0.0.1:5432/portfolio_test';

export default defineConfig({
  // The Next.js tsconfig keeps `jsx: preserve` for its own compiler; tests render components
  // directly, so the test transform compiles JSX with the automatic runtime instead.
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'apps/web/src'),
      // Tests execute server modules in Node; the client-only guard has nothing to protect there.
      'server-only': path.resolve(import.meta.dirname, 'tests/server-only-stub.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'packages/**/tests/**/*.test.ts',
      'apps/**/tests/**/*.test.ts',
      'apps/**/tests/**/*.test.tsx',
    ],
    globalSetup: ['tests/global-setup.ts'],
    // Database tests share one schema; run files sequentially to keep state predictable.
    fileParallelism: false,
    testTimeout: 20_000,
    env: {
      // Integration tests run against the test database, never the development one.
      DATABASE_URL: TEST_DATABASE_URL,
      ADMIN_AREA_ENABLED: 'true',
      NEXT_PUBLIC_SITE_URL: 'http://localhost:12000',
      SITE_NAME: 'Personal Portfolio',
      ADMIN_IDENTIFIER_SALT: 'test-identifier-salt',
      // Test-only key: it protects nothing real and must never be used in production.
      AUTH_ENCRYPTION_KEY: 'RSNXi4Owd1uZXgEVVugJ/E5YAo6e3Sfg4tqNQSeSogk=',
    },
  },
});
