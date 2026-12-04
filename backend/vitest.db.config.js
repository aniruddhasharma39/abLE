import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test-db/**/*.test.js'],
    fileParallelism: false,
  },
});
