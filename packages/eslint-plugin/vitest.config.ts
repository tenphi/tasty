import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    // Some tests start Node with a linter in it. On a busy computer that takes
    // longer than the 5 seconds a test has by default.
    testTimeout: 30_000,
    // As in the build: the rules report what Tasty says in development.
    env: { NODE_ENV: 'development' },
  },
});
