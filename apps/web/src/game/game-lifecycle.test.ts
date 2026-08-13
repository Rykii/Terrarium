import { describe, expect, it } from 'vitest';

import {
  createBrowserGameConfig,
  TERRARIUM_GAME_HEIGHT,
  TERRARIUM_GAME_WIDTH,
} from './game-config';
import {
  ContainerAlreadyMountedError,
  createSingleGameLifecycle,
  type GameInstance,
} from './game-lifecycle';

class FakeGame implements GameInstance {
  readonly config: string;
  destroyCalls = 0;
  removeCanvas: boolean | undefined;

  constructor(config: string) {
    this.config = config;
  }

  destroy(removeCanvas?: boolean): void {
    this.destroyCalls += 1;
    this.removeCanvas = removeCanvas;
  }
}

describe('single Phaser.Game lifecycle', () => {
  it('allows one instance per container, destroys once, and supports a clean remount', () => {
    const mount = createSingleGameLifecycle<object, string, string, FakeGame>(
      FakeGame,
      (_container, config) => config,
    );
    const container = {};
    const first = mount(container, 'first');

    expect(() => mount(container, 'duplicate')).toThrow(ContainerAlreadyMountedError);
    first.destroy();
    first.destroy();
    expect(first.game.destroyCalls).toBe(1);
    expect(first.game.removeCanvas).toBe(true);

    const second = mount(container, 'second');
    expect(second.game).not.toBe(first.game);
    expect(second.game.config).toBe('second');
  });

  it('assembles the fixed browser scene configuration without creating a DOM or Game', () => {
    const parent = {} as HTMLElement;
    const scene = {};
    const config = createBrowserGameConfig({
      parent,
      scene,
      renderer: 1,
      scaleMode: 2,
      autoCenter: 3,
    });

    expect(config).toMatchObject({
      parent,
      scene,
      width: TERRARIUM_GAME_WIDTH,
      height: TERRARIUM_GAME_HEIGHT,
      autoFocus: false,
    });
  });
});
