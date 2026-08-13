export interface GameInstance {
  destroy(removeCanvas?: boolean, noReturn?: boolean): void;
}

export interface GameConstructor<TConfig, TGame extends GameInstance> {
  new (config: TConfig): TGame;
}

export interface PhaserGameHandle<TGame extends GameInstance = GameInstance> {
  readonly game: TGame;
  destroy(): void;
}

export class ContainerAlreadyMountedError extends Error {
  constructor() {
    super('The Phaser container already owns a game instance');
    this.name = 'ContainerAlreadyMountedError';
  }
}

export function createSingleGameLifecycle<
  TContainer extends object,
  TOptions,
  TConfig,
  TGame extends GameInstance,
>(
  GameType: GameConstructor<TConfig, TGame>,
  buildConfig: (container: TContainer, options: TOptions) => TConfig,
): (container: TContainer, options: TOptions) => PhaserGameHandle<TGame> {
  const mountedContainers = new WeakSet<TContainer>();

  return (container, options) => {
    if (mountedContainers.has(container)) {
      throw new ContainerAlreadyMountedError();
    }
    mountedContainers.add(container);

    let destroyed = false;
    let game: TGame;
    try {
      game = new GameType(buildConfig(container, options));
    } catch (error) {
      mountedContainers.delete(container);
      throw error;
    }

    return Object.freeze({
      game,
      destroy(): void {
        if (destroyed) {
          return;
        }
        destroyed = true;
        mountedContainers.delete(container);
        game.destroy(true);
      },
    });
  };
}
