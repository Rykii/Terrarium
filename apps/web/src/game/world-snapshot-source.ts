import {
  type ClientProjectionSource,
  type WorldRenderSnapshot,
  type WorldSnapshotSource,
} from './contracts';

/**
 * Narrows the session projection before it enters the scene. Private reports, notebook,
 * participant state, and commands never cross this adapter.
 */
export function createWorldSnapshotSource(source: ClientProjectionSource): WorldSnapshotSource {
  let clientSnapshot: ReturnType<ClientProjectionSource['getSnapshot']> | undefined;
  let renderSnapshot: WorldRenderSnapshot | undefined;

  return Object.freeze({
    subscribe(listener: () => void): () => void {
      return source.subscribe(listener);
    },
    getSnapshot(): WorldRenderSnapshot {
      const current = source.getSnapshot();
      if (current === clientSnapshot && renderSnapshot !== undefined) {
        return renderSnapshot;
      }
      clientSnapshot = current;
      renderSnapshot = Object.freeze({
        publicWorld: current.publicWorld,
        playback: current.playback,
      });
      return renderSnapshot;
    },
  });
}
