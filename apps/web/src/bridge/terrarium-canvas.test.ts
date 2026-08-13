import { describe, expect, it } from 'vitest';

import type { SceneModelAdapter } from '../game/contracts';
import type { GameSessionClient } from '../session';
import {
  TerrariumCanvasMount,
  type CanvasGameHandle,
  type TerrariumGameMounter,
} from './canvas-mount';

const sceneModel = {} as SceneModelAdapter;

describe('React Phaser canvas mount ownership', () => {
  it('keeps at most one live game through a StrictMode setup-cleanup-setup cycle', () => {
    let liveGames = 0;
    let maximumLiveGames = 0;
    let destroys = 0;
    const mount: TerrariumGameMounter = (): CanvasGameHandle => {
      liveGames += 1;
      maximumLiveGames = Math.max(maximumLiveGames, liveGames);
      let destroyed = false;
      return {
        sceneModel,
        destroy(): void {
          if (!destroyed) {
            destroyed = true;
            destroys += 1;
            liveGames -= 1;
          }
        },
      };
    };
    const lifecycle = new TerrariumCanvasMount(mount);
    const host = {} as HTMLElement;
    const session = {} as GameSessionClient;

    lifecycle.attach(host, session, {});
    expect(() => lifecycle.attach(host, session, {})).toThrow(/已经挂载/);
    lifecycle.detach();
    lifecycle.attach(host, session, {});
    lifecycle.detach();
    lifecycle.detach();

    expect(maximumLiveGames).toBe(1);
    expect(liveGames).toBe(0);
    expect(destroys).toBe(2);
  });
});
