import { pathToFileURL } from 'node:url';

import {
  createTerrariumServerFromEnvironment,
  type TerrariumServerApplication,
} from './app.config.js';

export * from './app.config.js';

function isMainModule(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && pathToFileURL(entry).href === import.meta.url;
}

/** Explicit CLI lifecycle; importing this module never opens a listening socket. */
export async function startTerrariumServerCli(): Promise<TerrariumServerApplication> {
  const application = createTerrariumServerFromEnvironment();
  const endpoints = await application.start();
  console.info(
    `Terrarium server listening: apiBaseUrl=${endpoints.apiBaseUrl} endpoint=${endpoints.endpoint} contentHash=${endpoints.contentHash}`,
  );

  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    void application.stop().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return application;
}

if (isMainModule()) {
  startTerrariumServerCli().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown startup failure.';
    console.error(`Terrarium server failed to start: ${message}`);
    process.exitCode = 1;
  });
}
