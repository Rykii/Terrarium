export const TERRARIUM_GAME_WIDTH = 960;
export const TERRARIUM_GAME_HEIGHT = 700;
export const TERRARIUM_BACKGROUND_COLOR = '#29352f';

export interface BrowserGameConfigInput {
  readonly parent: HTMLElement;
  readonly scene: object;
  readonly renderer: number;
  readonly scaleMode: number;
  readonly autoCenter: number;
}

/** Pure config assembly kept DOM-free in tests; Phaser constants are injected by the runtime. */
export function createBrowserGameConfig(
  input: BrowserGameConfigInput,
): Readonly<Record<string, unknown>> {
  return Object.freeze({
    type: input.renderer,
    parent: input.parent,
    width: TERRARIUM_GAME_WIDTH,
    height: TERRARIUM_GAME_HEIGHT,
    backgroundColor: TERRARIUM_BACKGROUND_COLOR,
    transparent: false,
    antialias: true,
    autoFocus: false,
    banner: false,
    input: Object.freeze({ gamepad: false, activePointers: 1 }),
    scale: Object.freeze({
      mode: input.scaleMode,
      autoCenter: input.autoCenter,
      width: TERRARIUM_GAME_WIDTH,
      height: TERRARIUM_GAME_HEIGHT,
    }),
    scene: input.scene,
  });
}
