import type {
  LightBand,
  PlaybackEvent,
  TerrainType,
  TimeBand,
  WeatherType,
  WetnessBand,
} from '@terrarium/game-protocol/client';
import Phaser from 'phaser';

import type {
  HexSceneCell,
  HexSceneModel,
  SceneEntityGroup,
  SceneModelAdapter,
  WorldSnapshotSource,
} from './contracts';
import { ObjectRegistry, type ReconciliationValue } from './object-registry';
import {
  PlaybackDirector,
  type PlaybackCancellation,
  type PlaybackEventPlayer,
} from './playback-director';

const SCENE_KEY = 'terrarium-world';
const WORLD_WIDTH = 1160;
const WORLD_HEIGHT = 850;
const HEX_RADIUS = 50;
const HEX_WIDTH = Math.sqrt(3) * HEX_RADIUS;
const BOARD_WIDTH = HEX_WIDTH * 7.5;
const BOARD_HEIGHT = HEX_RADIUS * 11;
const BOARD_ORIGIN_X = (WORLD_WIDTH - BOARD_WIDTH) / 2 + HEX_WIDTH / 2;
const BOARD_ORIGIN_Y = (WORLD_HEIGHT - BOARD_HEIGHT) / 2 + HEX_RADIUS;
const MIN_ZOOM = 0.82;
const MAX_ZOOM = 1.28;

const CONTENT_IDS = Object.freeze({
  RICE: 'organism.jp-paddy.rice',
  LEAFHOPPER: 'organism.jp-paddy.leafhopper',
  FUNCTIONAL_GROUP: 'organism.jp-paddy.chironomid-proxy',
  SPIDER: 'organism.jp-paddy.spider',
  FROG: 'organism.jp-paddy.frog',
});

const TERRAIN_COLOR: Readonly<Record<TerrainType, number>> = Object.freeze({
  SHALLOW_WATER: 0x658c88,
  MUD: 0x746353,
  RICE: 0x687c52,
  BANK: 0x81775a,
  DITCH: 0x526f70,
  VEGETATION: 0x586f4d,
});

const WETNESS_ALPHA: Readonly<Record<WetnessBand, number>> = Object.freeze({
  DRY: 0,
  DAMP: 0.08,
  WET: 0.18,
  FLOODED: 0.3,
});

const LIGHT_ALPHA: Readonly<Record<LightBand, number>> = Object.freeze({
  SHADED: 0.2,
  MIXED: 0.08,
  BRIGHT: 0,
});

const TIME_TINT: Readonly<Record<TimeBand, readonly [number, number]>> = Object.freeze({
  MORNING: [0xe7d3a3, 0.08],
  DAY: [0xffffff, 0],
  EVENING: [0xb88969, 0.1],
});

interface CellRegistryValue extends ReconciliationValue {
  readonly cell: HexSceneCell;
}

interface CellRenderObject {
  readonly surface: Phaser.GameObjects.Graphics;
  readonly outline: Phaser.GameObjects.Graphics;
  cell: HexSceneCell;
}

interface EntityRegistryValue extends ReconciliationValue {
  readonly group: SceneEntityGroup;
}

interface EntityRenderObject {
  readonly graphics: Phaser.GameObjects.Graphics;
  group: SceneEntityGroup;
}

export interface TerrariumWorldSceneOptions {
  readonly source: WorldSnapshotSource;
  readonly sceneModel: SceneModelAdapter;
  readonly reducedMotion: boolean;
  readonly onInspectCell?: (cellId: string) => void;
  readonly onPlaybackComplete?: (playbackId: string) => void;
}

export function hexCenter(
  cell: Pick<HexSceneCell, 'coordinate'>,
): Readonly<{ x: number; y: number }> {
  const { column, row } = cell.coordinate;
  return Object.freeze({
    x: BOARD_ORIGIN_X + HEX_WIDTH * (column + (row % 2 === 0 ? 0 : 0.5)),
    y: BOARD_ORIGIN_Y + HEX_RADIUS * 1.5 * row,
  });
}

function hexPoints(): Phaser.Math.Vector2[] {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = Phaser.Math.DegToRad(60 * index - 30);
    return new Phaser.Math.Vector2(Math.cos(angle) * HEX_RADIUS, Math.sin(angle) * HEX_RADIUS);
  });
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashUnit(value: string, salt: number): number {
  return (stableHash(`${value}:${salt}`) % 10_000) / 10_000;
}

function drawTerrainDetails(graphics: Phaser.GameObjects.Graphics, cell: HexSceneCell): void {
  const seed = cell.cellId;
  if (
    cell.terrain === 'SHALLOW_WATER' ||
    cell.terrain === 'DITCH' ||
    cell.wetnessBand === 'FLOODED'
  ) {
    graphics.lineStyle(1.4, 0xb7cfbf, 0.42);
    for (let index = 0; index < 3; index += 1) {
      const x = -24 + hashUnit(seed, index) * 48;
      const y = -22 + hashUnit(seed, index + 10) * 44;
      graphics.strokeEllipse(x, y, 18 + index * 5, 5 + index, 24);
    }
  }

  if (cell.terrain === 'MUD' || cell.wetnessBand === 'DRY' || cell.wetnessBand === 'DAMP') {
    graphics.fillStyle(0x3f392f, cell.wetnessBand === 'DRY' ? 0.34 : 0.2);
    for (let index = 0; index < 8; index += 1) {
      graphics.fillCircle(
        -32 + hashUnit(seed, index + 20) * 64,
        -31 + hashUnit(seed, index + 40) * 62,
        1 + hashUnit(seed, index + 60) * 1.8,
      );
    }
  }

  if (cell.terrain === 'RICE') {
    graphics.lineStyle(2.2, 0x334b31, 0.92);
    for (let cluster = 0; cluster < 3; cluster += 1) {
      const x = -24 + cluster * 24 + hashUnit(seed, cluster + 70) * 5;
      const y = -2 + hashUnit(seed, cluster + 80) * 15;
      graphics.lineBetween(x, y + 19, x - 9, y - 17);
      graphics.lineBetween(x, y + 19, x + 2, y - 23);
      graphics.lineBetween(x, y + 19, x + 11, y - 13);
    }
  }

  if (cell.terrain === 'BANK' || cell.terrain === 'VEGETATION') {
    graphics.lineStyle(1.8, 0x354b31, 0.84);
    for (let blade = 0; blade < 9; blade += 1) {
      const x = -34 + blade * 8 + hashUnit(seed, blade + 90) * 3;
      const y = 20 + hashUnit(seed, blade + 100) * 8;
      graphics.lineBetween(x, y, x - 5 + hashUnit(seed, blade + 110) * 10, y - 18);
    }
  }
}

function renderCellSurface(object: CellRenderObject, selected: boolean): void {
  const { surface, outline, cell } = object;
  const center = hexCenter(cell);
  surface.setPosition(center.x, center.y).setDepth(1 + center.y / 10_000);
  outline.setPosition(center.x, center.y).setDepth(12);

  const points = hexPoints();
  surface.clear();
  surface.fillStyle(0x17221d, 0.3).fillPoints(
    points.map((point) => new Phaser.Math.Vector2(point.x + 3, point.y + 6)),
    true,
  );
  surface.fillStyle(TERRAIN_COLOR[cell.terrain], 1).fillPoints(points, true);
  const wetnessAlpha = WETNESS_ALPHA[cell.wetnessBand];
  if (wetnessAlpha > 0) {
    surface.fillStyle(0x78aaa4, wetnessAlpha).fillPoints(points, true);
  }
  const lightAlpha = LIGHT_ALPHA[cell.lightBand];
  if (lightAlpha > 0) {
    surface.fillStyle(0x1b2925, lightAlpha).fillPoints(points, true);
  }
  surface.lineStyle(1.3, 0x23332c, 0.72).strokePoints(points, true, true);
  drawTerrainDetails(surface, cell);

  outline.clear();
  if (selected) {
    outline.lineStyle(4, 0x78a9d5, 0.96).strokePoints(points, true, true);
  }
}

function drawRice(graphics: Phaser.GameObjects.Graphics): void {
  graphics.lineStyle(3, 0x29452f, 1);
  for (let index = 0; index < 7; index += 1) {
    const offset = (index - 3) * 3;
    graphics.lineBetween(offset, 15, offset - 7, -15 - Math.abs(index - 3) * 2);
  }
}

function drawLeafhopper(graphics: Phaser.GameObjects.Graphics): void {
  graphics.fillStyle(0xa8a06c, 1).fillEllipse(0, 0, 24, 10, 24);
  graphics.fillStyle(0x6d6e4b, 0.9).fillTriangle(7, -5, 18, 0, 7, 5);
  graphics.lineStyle(1.3, 0x31372d, 0.9).lineBetween(-5, 3, -11, 10).lineBetween(3, 3, 8, 10);
}

function drawFunctionalGroup(graphics: Phaser.GameObjects.Graphics, groupId: string): void {
  graphics.fillStyle(0x786f54, 0.78);
  for (let index = 0; index < 6; index += 1) {
    const angle = hashUnit(groupId, index) * Math.PI * 2;
    const distance = 5 + hashUnit(groupId, index + 10) * 16;
    graphics.fillEllipse(Math.cos(angle) * distance, Math.sin(angle) * distance, 4, 2.5, 12);
  }
  graphics.lineStyle(1.2, 0xb1a684, 0.55).strokeEllipse(0, 0, 42, 22, 24);
}

function drawSpider(graphics: Phaser.GameObjects.Graphics): void {
  graphics.lineStyle(2, 0x2f3028, 0.96);
  for (const direction of [-1, 1]) {
    for (let index = 0; index < 4; index += 1) {
      const y = -8 + index * 5;
      graphics.lineBetween(direction * 3, y * 0.4, direction * (12 + index * 2), y);
      graphics.lineBetween(direction * (12 + index * 2), y, direction * 20, y + (index - 1.5) * 4);
    }
  }
  graphics.fillStyle(0x414037, 1).fillEllipse(0, 1, 17, 21, 20).fillCircle(0, -9, 6);
}

function drawFrog(graphics: Phaser.GameObjects.Graphics): void {
  graphics.fillStyle(0x647655, 1).fillEllipse(0, 1, 38, 25, 24);
  graphics
    .fillStyle(0x536348, 1)
    .fillTriangle(-10, 5, -28, 14, -16, -7)
    .fillTriangle(10, 5, 28, 14, 16, -7)
    .fillEllipse(0, -8, 25, 14, 20);
  graphics.lineStyle(2, 0x344235, 0.8).strokeEllipse(0, 1, 38, 25, 24);
}

function drawUnknownGroup(graphics: Phaser.GameObjects.Graphics): void {
  graphics.fillStyle(0x6c7463, 0.85).fillCircle(0, 0, 7);
  graphics.lineStyle(2, 0xc4c4a9, 0.75).strokeCircle(0, 0, 12);
}

function renderEntity(
  object: EntityRenderObject,
  cellsById: ReadonlyMap<string, HexSceneCell>,
): void {
  const { graphics, group } = object;
  const cell = cellsById.get(group.cellId);
  graphics.clear();
  if (cell === undefined) {
    graphics.setVisible(false);
    return;
  }

  const position = entityPosition(group, cell);
  graphics
    .setVisible(true)
    .setPosition(position.x, position.y)
    .setDepth(4 + position.y / 10_000);

  switch (group.contentId) {
    case CONTENT_IDS.RICE:
      drawRice(graphics);
      break;
    case CONTENT_IDS.LEAFHOPPER:
      drawLeafhopper(graphics);
      break;
    case CONTENT_IDS.FUNCTIONAL_GROUP:
      drawFunctionalGroup(graphics, group.groupId);
      break;
    case CONTENT_IDS.SPIDER:
      drawSpider(graphics);
      break;
    case CONTENT_IDS.FROG:
      drawFrog(graphics);
      break;
    default:
      drawUnknownGroup(graphics);
  }
}

function entityPosition(
  group: SceneEntityGroup,
  cell: HexSceneCell,
): Readonly<{ x: number; y: number }> {
  const center = hexCenter(cell);
  return Object.freeze({
    x: center.x + (hashUnit(group.groupId, 201) - 0.5) * 30,
    y: center.y + (hashUnit(group.groupId, 202) - 0.5) * 22,
  });
}

class ScenePlaybackPlayer implements PlaybackEventPlayer {
  readonly #scene: TerrariumWorldScene;

  constructor(scene: TerrariumWorldScene) {
    this.#scene = scene;
  }

  play(event: PlaybackEvent, cancellation: PlaybackCancellation): Promise<void> {
    return this.#scene.playEvent(event, cancellation);
  }
}

export class TerrariumWorldScene extends Phaser.Scene {
  readonly #options: TerrariumWorldSceneOptions;

  #model: HexSceneModel | undefined;
  #selectedCellId: string | undefined;
  #removeSourceListener: (() => void) | undefined;
  #director: PlaybackDirector | undefined;
  #weatherLayer: Phaser.GameObjects.Graphics | undefined;
  #rainFrame = -1;
  #dragPoint: Readonly<{ x: number; y: number }> | undefined;

  readonly #cellRegistry = new ObjectRegistry<CellRegistryValue, CellRenderObject>({
    create: ({ cell }) => this.createCell(cell),
    update: (object, { cell }) => {
      object.cell = cell;
      renderCellSurface(object, cell.cellId === this.#selectedCellId);
    },
    destroy: (object) => {
      object.surface.destroy();
      object.outline.destroy();
    },
  });

  readonly #entityRegistry = new ObjectRegistry<EntityRegistryValue, EntityRenderObject>({
    create: ({ group }) => this.createEntity(group),
    update: (object, { group }) => {
      object.group = group;
      if (this.#model !== undefined) {
        renderEntity(object, this.#model.cellsById);
      }
    },
    destroy: (object) => object.graphics.destroy(),
  });

  constructor(options: TerrariumWorldSceneOptions) {
    super({ key: SCENE_KEY });
    this.#options = options;
  }

  create(): void {
    this.cameras.main
      .setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
      .centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2);
    this.drawBoardBase();
    this.#weatherLayer = this.add.graphics().setScrollFactor(0).setDepth(8);
    this.#director = new PlaybackDirector(
      new ScenePlaybackPlayer(this),
      this.#options.onPlaybackComplete,
    );

    this.configureCameraInput();
    this.reconcileProjection();
    this.#removeSourceListener = this.#options.source.subscribe(() => this.reconcileProjection());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  update(time: number): void {
    const rainFrame = Math.floor(time / 90);
    if (
      !this.#options.reducedMotion &&
      this.#model?.weather === 'RAIN' &&
      rainFrame !== this.#rainFrame
    ) {
      this.#rainFrame = rainFrame;
      this.renderWeather(this.#model.weather, this.#model.timeBand, time);
    }
  }

  playEvent(event: PlaybackEvent, cancellation: PlaybackCancellation): Promise<void> {
    if (event.cue === 'ENTITY_MOVED' && event.actorGroupId !== undefined) {
      const entity = this.#entityRegistry.get(event.actorGroupId);
      const fromCell =
        event.fromCellId === undefined ? undefined : this.#model?.cellsById.get(event.fromCellId);
      const toCell =
        event.toCellId === undefined ? undefined : this.#model?.cellsById.get(event.toCellId);
      if (entity !== undefined && fromCell !== undefined && toCell !== undefined) {
        const from = entityPosition(entity.group, fromCell);
        const to = entityPosition(entity.group, toCell);
        entity.graphics.setPosition(from.x, from.y);
        return this.tweenObject(entity.graphics, { x: to.x, y: to.y }, 650, cancellation);
      }
    }

    const actor =
      event.actorGroupId === undefined ? undefined : this.#entityRegistry.get(event.actorGroupId);
    const target =
      event.targetGroupId === undefined ? undefined : this.#entityRegistry.get(event.targetGroupId);
    const entity = actor ?? target;
    if (entity !== undefined) {
      return this.tweenObject(
        entity.graphics,
        { alpha: 0.42, scaleX: 1.16, scaleY: 1.16, yoyo: true },
        360,
        cancellation,
      );
    }

    const cellId = event.toCellId ?? event.fromCellId;
    const cell = cellId === undefined ? undefined : this.#cellRegistry.get(cellId);
    if (cell !== undefined) {
      return this.tweenObject(cell.outline, { alpha: 0.35, yoyo: true }, 380, cancellation);
    }

    return Promise.resolve();
  }

  private createCell(cell: HexSceneCell): CellRenderObject {
    const surface = this.add.graphics();
    const outline = this.add.graphics();
    const object: CellRenderObject = { surface, outline, cell };
    renderCellSurface(object, cell.cellId === this.#selectedCellId);
    surface.setInteractive(new Phaser.Geom.Polygon(hexPoints()), Phaser.Geom.Polygon.Contains);
    surface.on(Phaser.Input.Events.POINTER_DOWN, () => this.selectCell(cell.cellId));
    return object;
  }

  private drawBoardBase(): void {
    const base = this.add.graphics().setDepth(0);
    base
      .fillStyle(0x16211c, 0.34)
      .fillEllipse(WORLD_WIDTH / 2 + 8, WORLD_HEIGHT / 2 + 18, 790, 650, 56);
    base.fillStyle(0x665848, 1).fillEllipse(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 785, 645, 56);
    base.fillStyle(0x7a7159, 0.9).fillEllipse(WORLD_WIDTH / 2, WORLD_HEIGHT / 2 - 12, 765, 610, 56);
    base
      .lineStyle(5, 0x334334, 0.75)
      .strokeEllipse(WORLD_WIDTH / 2, WORLD_HEIGHT / 2 - 13, 766, 611, 56);
  }

  private createEntity(group: SceneEntityGroup): EntityRenderObject {
    const object: EntityRenderObject = { graphics: this.add.graphics(), group };
    if (this.#model !== undefined) {
      renderEntity(object, this.#model.cellsById);
    }
    return object;
  }

  private selectCell(cellId: string): void {
    const previousId = this.#selectedCellId;
    this.#selectedCellId = cellId;
    if (previousId !== undefined) {
      const previous = this.#cellRegistry.get(previousId);
      if (previous !== undefined) {
        renderCellSurface(previous, false);
      }
    }
    const current = this.#cellRegistry.get(cellId);
    if (current !== undefined) {
      renderCellSurface(current, true);
    }
    this.#options.onInspectCell?.(cellId);
  }

  private reconcileProjection(): void {
    const renderSnapshot = this.#options.source.getSnapshot();
    const model = this.#options.sceneModel.getSnapshot();
    this.#model = model;
    this.#cellRegistry.reconcile(model.cells.map((cell) => ({ key: cell.cellId, cell })));
    this.#entityRegistry.reconcile(model.groups.map((group) => ({ key: group.groupId, group })));
    this.renderWeather(model.weather, model.timeBand, 0);
    this.#director?.reconcile(renderSnapshot.playback);
  }

  private renderWeather(weather: WeatherType, timeBand: TimeBand, time: number): void {
    const layer = this.#weatherLayer;
    if (layer === undefined) {
      return;
    }
    layer.clear();
    const [timeColor, timeAlpha] = TIME_TINT[timeBand];
    if (timeAlpha > 0) {
      layer.fillStyle(timeColor, timeAlpha).fillRect(0, 0, this.scale.width, this.scale.height);
    }
    if (weather === 'CLOUDY' || weather === 'RAIN') {
      layer
        .fillStyle(0x23322f, weather === 'RAIN' ? 0.16 : 0.1)
        .fillRect(0, 0, this.scale.width, this.scale.height);
      layer
        .fillStyle(0xb9c5bb, 0.06)
        .fillEllipse(220, 130, 430, 170, 40)
        .fillEllipse(740, 250, 520, 190, 40);
    }
    if (weather === 'RAIN') {
      const offset = this.#options.reducedMotion ? 0 : Math.floor(time / 90) % 24;
      layer.lineStyle(1.2, 0xb8d0cf, 0.34);
      for (let index = 0; index < 54; index += 1) {
        const x = (index * 137 + offset * 13) % this.scale.width;
        const y = (index * 83 + offset * 19) % this.scale.height;
        layer.lineBetween(x, y, x - 5, y + 15);
      }
    }
  }

  private configureCameraInput(): void {
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      this.#dragPoint = Object.freeze({ x: pointer.x, y: pointer.y });
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, () => {
      this.#dragPoint = undefined;
    });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || this.#dragPoint === undefined) {
        return;
      }
      const camera = this.cameras.main;
      camera.scrollX -= (pointer.x - this.#dragPoint.x) / camera.zoom;
      camera.scrollY -= (pointer.y - this.#dragPoint.y) / camera.zoom;
      this.#dragPoint = Object.freeze({ x: pointer.x, y: pointer.y });
    });
    this.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (
        _pointer: Phaser.Input.Pointer,
        _gameObjects: readonly Phaser.GameObjects.GameObject[],
        _deltaX: number,
        deltaY: number,
      ) => {
        const camera = this.cameras.main;
        camera.setZoom(Phaser.Math.Clamp(camera.zoom - deltaY * 0.001, MIN_ZOOM, MAX_ZOOM));
      },
    );
  }

  private tweenObject(
    target: Phaser.GameObjects.Graphics,
    values: Readonly<Record<string, number | boolean>>,
    duration: number,
    cancellation: PlaybackCancellation,
  ): Promise<void> {
    if (this.#options.reducedMotion) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        target.setAlpha(1).setScale(1);
        resolve();
      };
      const tween = this.tweens.add({
        targets: target,
        ...values,
        duration,
        ease: 'Sine.easeInOut',
        onComplete: finish,
      });
      void cancellation.cancelled.then(() => {
        tween.stop();
        finish();
      });
    });
  }

  private cleanup(): void {
    this.#removeSourceListener?.();
    this.#removeSourceListener = undefined;
    this.#director?.cancel();
    this.#director = undefined;
    this.#cellRegistry.clear();
    this.#entityRegistry.clear();
  }
}
