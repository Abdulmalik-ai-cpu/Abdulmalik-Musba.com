import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/**/tests/**/*.test.ts', 'apps/**/tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    // Database tests share one schema; run files sequentially to keep state predictable.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
