import Phaser from 'phaser';

import type { ClientProjectionSource, SceneModelAdapter } from './contracts';
import { createBrowserGameConfig } from './game-config';
import { createSingleGameLifecycle, type PhaserGameHandle } from './game-lifecycle';
import { TerrariumWorldScene } from './phaser-scene';
import { PublicSceneModelAdapter } from './scene-model';
import { createWorldSnapshotSource } from './world-snapshot-source';

export interface TerrariumGameOptions {
  readonly reducedMotion?: boolean;
  readonly onInspectCell?: (cellId: string) => void;
  readonly onPlaybackComplete?: (playbackId: string) => void;
}

interface MountOptions {
  readonly source: ReturnType<typeof createWorldSnapshotSource>;
  readonly sceneModel: SceneModelAdapter;
  readonly options: TerrariumGameOptions;
}

export interface TerrariumGameHandle extends PhaserGameHandle<Phaser.Game> {
  /** Public-only, readonly contract for the synchronized DOM semantic grid. */
  readonly sceneModel: SceneModelAdapter;
}

const mountPhaserGame = createSingleGameLifecycle<
  HTMLElement,
  MountOptions,
  Phaser.Types.Core.GameConfig,
  Phaser.Game
>(
  Phaser.Game,
  (container, { source, sceneModel, options }) =>
    createBrowserGameConfig({
      parent: container,
      renderer: Phaser.AUTO,
      scaleMode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      scene: new TerrariumWorldScene({
        source,
        sceneModel,
        reducedMotion: options.reducedMotion ?? false,
        ...(options.onInspectCell === undefined ? {} : { onInspectCell: options.onInspectCell }),
        ...(options.onPlaybackComplete === undefined
          ? {}
          : { onPlaybackComplete: options.onPlaybackComplete }),
      }),
    }) as Phaser.Types.Core.GameConfig,
);

/** The only browser lifecycle factory for the Terrarium Phaser.Game instance. */
export function mountTerrariumGame(
  container: HTMLElement,
  client: ClientProjectionSource,
  options: TerrariumGameOptions = {},
): TerrariumGameHandle {
  const source = createWorldSnapshotSource(client);
  const sceneModel = new PublicSceneModelAdapter(source);
  const handle = mountPhaserGame(container, { source, sceneModel, options });
  return Object.freeze({
    game: handle.game,
    sceneModel,
    destroy: handle.destroy,
  });
}
