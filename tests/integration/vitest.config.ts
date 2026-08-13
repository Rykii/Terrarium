import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

function workspacePath(relativePath: string): string {
  return fileURLToPath(new URL(`../../${relativePath}`, import.meta.url));
}

export default defineConfig({
  resolve: {
    alias: {
      '@colyseus/sdk': workspacePath('apps/web/node_modules/@colyseus/sdk/build/index.mjs'),
      '@terrarium/game-content': workspacePath('packages/game-content/src/index.ts'),
      '@terrarium/game-protocol/client': workspacePath('packages/game-protocol/src/client.ts'),
      '@terrarium/game-protocol': workspacePath('packages/game-protocol/src/index.ts'),
    },
  },
  test: {
    fileParallelism: false,
    hookTimeout: 15_000,
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 20_000,
  },
});
