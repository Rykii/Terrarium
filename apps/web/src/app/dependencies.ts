import type { BrowserAudioRuntimeOptions } from '../audio';
import type { SessionStoragePort } from '../session';
import type { RoomConnector } from '../session/room-connection';

/**
 * Deployment-owned boot contract. WP-15 must inject the exact compiled content hash; this module
 * never imports game-content internals and never substitutes a development or fallback hash.
 */
export interface AppDependencies {
  readonly contentHash: string;
  readonly endpoint?: string;
  readonly apiBaseUrl?: string;
  readonly fetch?: typeof fetch;
  readonly sessionStorage?: SessionStoragePort;
  readonly roomConnector?: RoomConnector;
  readonly audio?: BrowserAudioRuntimeOptions;
  readonly navigation?: AppNavigationPort;
}

export interface AppNavigationPort {
  readonly initialUrl: string;
  showHome(): void;
  showStudy(experimentId: string): void;
}

export function createBrowserNavigation(): AppNavigationPort {
  if (typeof location === 'undefined' || typeof history === 'undefined') {
    throw new Error('浏览器导航不可用。');
  }
  return {
    initialUrl: location.href,
    showHome(): void {
      history.pushState(null, '', '/');
    },
    showStudy(experimentId: string): void {
      history.pushState(null, '', `/study/${encodeURIComponent(experimentId)}`);
    },
  };
}
