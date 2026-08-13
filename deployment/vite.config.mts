import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: 'deployment/dist/server',
    ssr: 'apps/server/src/index.ts',
    target: 'node24',
    rollupOptions: {
      output: {
        entryFileNames: 'server.mjs',
        format: 'es',
      },
    },
  },
  ssr: {
    noExternal: true,
  },
});
