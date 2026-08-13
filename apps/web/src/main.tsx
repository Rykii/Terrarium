import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import {
  ApplicationErrorBoundary,
  createTerrariumApplication,
  TerrariumApp,
  type AppDependencies,
  type TerrariumApplication,
} from './app';

export interface TerrariumWebBootConfig extends AppDependencies {
  readonly rootElement: HTMLElement;
  readonly strictMode?: boolean;
}

export interface TerrariumWebHandle {
  readonly application: TerrariumApplication;
  dispose(): Promise<void>;
}

/**
 * WP-15 composition entry. It must receive the real compiled content hash and a concrete DOM root;
 * this WP intentionally does not guess content data or require an index.html/Vite root.
 */
export function mountTerrariumWeb(config: TerrariumWebBootConfig): TerrariumWebHandle {
  const application = createTerrariumApplication(config);
  const root: Root = createRoot(config.rootElement);
  const tree = (
    <ApplicationErrorBoundary onReturnHome={() => void application.returnHome()}>
      <TerrariumApp application={application} />
    </ApplicationErrorBoundary>
  );
  root.render(config.strictMode === false ? tree : <StrictMode>{tree}</StrictMode>);

  let disposed = false;
  return Object.freeze({
    application,
    async dispose(): Promise<void> {
      if (disposed) {
        return;
      }
      disposed = true;
      root.unmount();
      await application.dispose();
    },
  });
}

export * from './app';
export * from './audio';
export * from './bridge';
