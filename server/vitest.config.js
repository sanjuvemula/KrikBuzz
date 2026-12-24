import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { globalSetup: './test/globalSetup.js', testTimeout: 15_000, hookTimeout: 30_000 },
});
