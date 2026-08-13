import type { SceneModelAdapter } from '../game/contracts';
import type { GameSessionClient } from '../session';

export interface CanvasGameOptions {
  readonly reducedMotion?: boolean;
  readonly onInspectCell?: (cellId: string) => void;
  readonly onPlaybackComplete?: (playbackId: string) => void;
}

export interface CanvasGameHandle {
  readonly sceneModel: SceneModelAdapter;
  destroy(): void;
}

export type TerrariumGameMounter = (
  container: HTMLElement,
  session: GameSessionClient,
  options: CanvasGameOptions,
) => CanvasGameHandle;

/** Imperative one-host owner used by the React Effect and directly testable without Phaser/DOM. */
export class TerrariumCanvasMount {
  readonly #mount: TerrariumGameMounter;
  #handle: CanvasGameHandle | undefined;

  constructor(mount: TerrariumGameMounter) {
    this.#mount = mount;
  }

  get sceneModel(): SceneModelAdapter | undefined {
    return this.#handle?.sceneModel;
  }

  attach(
    host: HTMLElement,
    session: GameSessionClient,
    options: CanvasGameOptions,
  ): SceneModelAdapter {
    if (this.#handle !== undefined) {
      throw new Error('生态箱画布已经挂载到当前 React host。');
    }
    const handle = this.#mount(host, session, options);
    this.#handle = handle;
    return handle.sceneModel;
  }

  detach(): void {
    const handle = this.#handle;
    if (handle === undefined) {
      return;
    }
    this.#handle = undefined;
    handle.destroy();
  }
}
