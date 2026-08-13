import type { PublicCellProjection } from '@terrarium/game-protocol/client';

import {
  HEX_GRID_HEIGHT,
  HEX_GRID_WIDTH,
  type HexSceneCell,
  type HexSceneModel,
  type SceneEntityGroup,
  type SceneModelAdapter,
  type SceneModelListener,
  type WorldRenderSnapshot,
  type WorldSnapshotSource,
} from './contracts';

export class InvalidWorldProjectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidWorldProjectionError';
  }
}

function compareCoordinates(
  left: PublicCellProjection['coordinate'],
  right: PublicCellProjection['coordinate'],
): number {
  return left.row - right.row || left.column - right.column;
}

function freezeArray<T>(values: Iterable<T>): readonly T[] {
  return Object.freeze(Array.from(values));
}

export function createHexSceneModel(source: WorldRenderSnapshot): HexSceneModel {
  const cells: HexSceneCell[] = [];
  const groups: SceneEntityGroup[] = [];
  const coordinateKeys = new Set<string>();
  const groupIds = new Set<string>();

  source.publicWorld.cells.forEach((cell, cellId) => {
    const { column, row } = cell.coordinate;
    if (
      !Number.isInteger(column) ||
      !Number.isInteger(row) ||
      column < 0 ||
      column >= HEX_GRID_WIDTH ||
      row < 0 ||
      row >= HEX_GRID_HEIGHT
    ) {
      throw new InvalidWorldProjectionError(
        `Cell ${cellId} has coordinate (${column}, ${row}) outside the 7x7 grid`,
      );
    }

    const coordinateKey = `${column},${row}`;
    if (coordinateKeys.has(coordinateKey)) {
      throw new InvalidWorldProjectionError(
        `Coordinate ${coordinateKey} is assigned more than once`,
      );
    }
    coordinateKeys.add(coordinateKey);

    const visibleEntityGroups = [];
    for (const group of cell.visibleEntityGroups) {
      if (groupIds.has(group.groupId)) {
        throw new InvalidWorldProjectionError(
          `Visible group ${group.groupId} is assigned more than once`,
        );
      }
      groupIds.add(group.groupId);
      visibleEntityGroups.push(
        Object.freeze({ groupId: group.groupId, contentId: group.contentId }),
      );
      groups.push(Object.freeze({ groupId: group.groupId, contentId: group.contentId, cellId }));
    }

    cells.push(
      Object.freeze({
        cellId,
        coordinate: Object.freeze({ column, row }),
        terrain: cell.terrain,
        wetnessBand: cell.wetnessBand,
        lightBand: cell.lightBand,
        visibleEntityGroups: freezeArray(visibleEntityGroups),
        publicCues: freezeArray(cell.publicCues),
      }),
    );
  });

  const expectedCellCount = HEX_GRID_WIDTH * HEX_GRID_HEIGHT;
  if (cells.length !== expectedCellCount) {
    throw new InvalidWorldProjectionError(
      `The scene requires ${expectedCellCount} public cells, received ${cells.length}`,
    );
  }

  cells.sort((left, right) => compareCoordinates(left.coordinate, right.coordinate));
  groups.sort((left, right) =>
    left.groupId < right.groupId ? -1 : left.groupId > right.groupId ? 1 : 0,
  );

  return Object.freeze({
    worldRevision: source.publicWorld.worldRevision,
    weather: source.publicWorld.weather,
    timeBand: source.publicWorld.timeBand,
    cells: freezeArray(cells),
    cellsById: new ReadonlyCellMap(cells.map((cell) => [cell.cellId, cell])),
    groups: freezeArray(groups),
  });
}

class ReadonlyCellMap implements ReadonlyMap<string, HexSceneCell> {
  readonly #values: Map<string, HexSceneCell>;

  constructor(entries: Iterable<readonly [string, HexSceneCell]>) {
    this.#values = new Map(entries);
    Object.freeze(this);
  }

  get size(): number {
    return this.#values.size;
  }

  get(key: string): HexSceneCell | undefined {
    return this.#values.get(key);
  }

  has(key: string): boolean {
    return this.#values.has(key);
  }

  entries(): MapIterator<[string, HexSceneCell]> {
    return this.#values.entries();
  }

  keys(): MapIterator<string> {
    return this.#values.keys();
  }

  values(): MapIterator<HexSceneCell> {
    return this.#values.values();
  }

  forEach(
    callbackfn: (value: HexSceneCell, key: string, map: ReadonlyMap<string, HexSceneCell>) => void,
    thisArg?: unknown,
  ): void {
    this.#values.forEach((value, key) => callbackfn.call(thisArg, value, key, this));
  }

  [Symbol.iterator](): MapIterator<[string, HexSceneCell]> {
    return this.entries();
  }
}

export class PublicSceneModelAdapter implements SceneModelAdapter {
  readonly #source: WorldSnapshotSource;
  readonly #listeners = new Set<SceneModelListener>();

  #snapshot: HexSceneModel | undefined;
  #worldRevision: number | undefined;
  #removeSourceListener: (() => void) | undefined;

  constructor(source: WorldSnapshotSource) {
    this.#source = source;
  }

  getSnapshot(): HexSceneModel {
    const renderSnapshot = this.#source.getSnapshot();
    if (
      this.#snapshot !== undefined &&
      this.#worldRevision === renderSnapshot.publicWorld.worldRevision
    ) {
      return this.#snapshot;
    }

    this.#snapshot = createHexSceneModel(renderSnapshot);
    this.#worldRevision = renderSnapshot.publicWorld.worldRevision;
    return this.#snapshot;
  }

  subscribe(listener: SceneModelListener): () => void {
    this.#listeners.add(listener);
    if (this.#removeSourceListener === undefined) {
      this.#removeSourceListener = this.#source.subscribe(() => this.publish());
    }

    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) {
        this.#removeSourceListener?.();
        this.#removeSourceListener = undefined;
      }
    };
  }

  private publish(): void {
    const previous = this.#snapshot;
    const current = this.getSnapshot();
    if (current === previous) {
      return;
    }
    for (const listener of this.#listeners) {
      listener(current);
    }
  }
}
