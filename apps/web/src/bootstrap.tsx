import { mountTerrariumWeb } from './main';

function sameOriginWebSocketEndpoint(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/colyseus`;
}

function requiredContentHash(): string {
  if (typeof __TERRARIUM_CONTENT_HASH__ !== 'string' || __TERRARIUM_CONTENT_HASH__.length === 0) {
    throw new Error('Terrarium was built without the compiled Study 01 content hash.');
  }
  return __TERRARIUM_CONTENT_HASH__;
}

function rootElement(): HTMLElement {
  const root = document.getElementById('root');
  if (root === null) {
    throw new Error('Terrarium bootstrap root is missing.');
  }
  return root;
}

mountTerrariumWeb({
  rootElement: rootElement(),
  contentHash: requiredContentHash(),
  apiBaseUrl: import.meta.env.VITE_TERRARIUM_API_BASE_URL ?? '',
  endpoint: import.meta.env.VITE_TERRARIUM_WS_ENDPOINT || sameOriginWebSocketEndpoint(),
});
