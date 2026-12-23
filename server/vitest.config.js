import { defineConfig } from 'vitest/config';

export default defineConfig({
  // One test file at a time: they share a database connection.
  test: { fileParallelism: false, testTimeout: 15_000, hookTimeout: 120_000 },
});
