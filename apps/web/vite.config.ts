import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { createServer, defineConfig, type Plugin } from 'vite';

const contentHashModuleId = '@terrarium/game-content';

function study01ContentHash(): Plugin {
  let contentHash: string | undefined;

  return {
    name: 'terrarium-study01-content-hash',
    async config() {
      // The web package deliberately has no runtime game-content dependency. Load the server's
      // public workspace export only while assembling the browser artifact, then inject its scalar hash.
      const server = await createServer({
        configFile: false,
        root: fileURLToPath(new URL('../server', import.meta.url)),
        appType: 'custom',
        logLevel: 'error',
      });
      try {
        const content = await server.ssrLoadModule<{ study01ContentHash: unknown }>(
          contentHashModuleId,
        );
        if (
          typeof content.study01ContentHash !== 'string' ||
          content.study01ContentHash.length === 0
        ) {
          throw new TypeError('The compiled Study 01 content hash is unavailable.');
        }
        contentHash = content.study01ContentHash;
      } finally {
        await server.close();
      }

      return {
        define: {
          __TERRARIUM_CONTENT_HASH__: JSON.stringify(contentHash),
        },
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), study01ContentHash()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:2567',
      '/healthz': 'http://127.0.0.1:2567',
      '/readyz': 'http://127.0.0.1:2567',
      '/colyseus': {
        target: 'ws://127.0.0.1:2567',
        ws: true,
        rewrite: (path) => path.replace(/^\/colyseus/u, ''),
      },
    },
  },
});
