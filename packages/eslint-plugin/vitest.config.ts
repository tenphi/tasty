import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    // Some tests start Node with a linter in it. On a busy computer that takes
    // longer than the 5 seconds a test has by default.
    testTimeout: 30_000,
  },
});
