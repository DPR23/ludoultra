import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __STANDALONE__: 'false' },
  test: {
    projects: [
      { test: { name: 'engine', include: ['packages/engine/test/**/*.test.ts'] } },
      { test: { name: 'shared', include: ['packages/shared/test/**/*.test.ts'] } },
      { test: { name: 'ai', include: ['packages/ai/test/**/*.test.ts'], testTimeout: 60_000 } },
      { test: { name: 'server', include: ['apps/server/test/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 30_000 } },
      { extends: true, test: { name: 'web', include: ['apps/web/test/**/*.test.{ts,tsx}'], environment: 'jsdom' } },
    ],
  },
});
