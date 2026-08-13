import type {
  ClientProjection,
  ImmutablePublicWorld,
  PlaybackProjection,
  PublicCellProjection,
} from '@terrarium/game-protocol/client';
import { describe, expect, it } from 'vitest';

import type { ClientProjectionSource, SceneModelListener, WorldRenderSnapshot } from './contracts';
import {
  createHexSceneModel,
  InvalidWorldProjectionError,
  PublicSceneModelAdapter,
} from './scene-model';
import { createWorldSnapshotSource } from './world-snapshot-source';

const CONTENT_IDS = [
  'organism.jp-paddy.rice',
  'organism.jp-paddy.leafhopper',
  'organism.jp-paddy.chironomid-proxy',
  'organism.jp-paddy.spider',
  'organism.jp-paddy.frog',
] as const;

const EMPTY_PLAYBACK: PlaybackProjection = Object.freeze({
  playbackId: '',
  day: 1,
  status: 'NONE',
  events: Object.freeze([]),
});

function createCell(column: number, row: number): PublicCellProjection {
  const groupIndex = row === 0 && column < CONTENT_IDS.length ? column : -1;
  return Object.freeze({
    coordinate: Object.freeze({ column, row }),
    terrain: column % 3 === 0 ? 'SHALLOW_WATER' : row % 2 === 0 ? 'RICE' : 'MUD',
    wetnessBand: column % 3 === 0 ? 'FLOODED' : 'DAMP',
    lightBand: row % 2 === 0 ? 'BRIGHT' : 'MIXED',
    visibleEntityGroups:
      groupIndex < 0
        ? Object.freeze([])
        : Object.freeze([
            Object.freeze({
              groupId: `group.${groupIndex}`,
              contentId: CONTENT_IDS[groupIndex] ?? CONTENT_IDS[0],
            }),
          ]),
    publicCues: Object.freeze([]),
  });
}

function createWorld(
  mutate?: (cells: Map<string, PublicCellProjection>) => void,
): ImmutablePublicWorld {
  const cells = new Map<string, PublicCellProjection>();
  for (let row = 0; row < 7; row += 1) {
    for (let column = 0; column < 7; column += 1) {
      cells.set(`cell.${row}.${column}`, createCell(column, row));
    }
  }
  mutate?.(cells);
  return Object.freeze({ worldRevision: 1, cells, weather: 'RAIN', timeBand: 'MORNING' });
}

function renderSnapshot(world = createWorld()): WorldRenderSnapshot {
  return Object.freeze({ publicWorld: world, playback: EMPTY_PLAYBACK });
}

describe('public scene model', () => {
  it('lays out exactly 7x7 HEX_ODD_R coordinates and keys visible groups by groupId', () => {
    const model = createHexSceneModel(renderSnapshot());

    expect(model.cells).toHaveLength(49);
    expect(model.cells[0]?.coordinate).toEqual({ column: 0, row: 0 });
    expect(model.cells[48]?.coordinate).toEqual({ column: 6, row: 6 });
    expect(model.groups.map(({ groupId }) => groupId)).toEqual([
      'group.0',
      'group.1',
      'group.2',
      'group.3',
      'group.4',
    ]);
    expect(model.cells[0]?.visibleEntityGroups[0]?.groupId).toBe('group.0');
  });

  it('rejects duplicate coordinates and group identities', () => {
    const duplicateCoordinate = createWorld((cells) => {
      cells.set('cell.0.1', createCell(0, 0));
    });
    expect(() => createHexSceneModel(renderSnapshot(duplicateCoordinate))).toThrow(
      InvalidWorldProjectionError,
    );

    const duplicateGroup = createWorld((cells) => {
      const original = cells.get('cell.0.0');
      const target = cells.get('cell.0.1');
      if (original !== undefined && target !== undefined) {
        cells.set(
          'cell.0.1',
          Object.freeze({
            ...target,
            visibleEntityGroups: original.visibleEntityGroups,
          }),
        );
      }
    });
    expect(() => createHexSceneModel(renderSnapshot(duplicateGroup))).toThrow(
      InvalidWorldProjectionError,
    );
  });

  it('structurally removes private and non-render fields before the scene source', () => {
    const publicWorld = createWorld();
    const clientSnapshot = Object.freeze({
      publicWorld,
      playback: EMPTY_PLAYBACK,
      myPrivateReport: Object.freeze({
        reportRevision: 9,
        readings: Object.freeze([{ text: 'private value' }]),
      }),
      notebook: Object.freeze({ secretDraft: 'not for the scene' }),
    }) as unknown as ClientProjection;
    const client: ClientProjectionSource = {
      subscribe: () => () => undefined,
      getSnapshot: () => clientSnapshot,
    };

    const sceneSource = createWorldSnapshotSource(client);
    const sceneInput = sceneSource.getSnapshot();

    expect(Object.keys(sceneInput).sort()).toEqual(['playback', 'publicWorld']);
    expect(sceneInput).not.toHaveProperty('myPrivateReport');
    expect(sceneInput).not.toHaveProperty('notebook');
    expect(sceneSource.getSnapshot()).toBe(sceneInput);
  });

  it('publishes a new readonly semantic grid model only when worldRevision changes', () => {
    let current = renderSnapshot();
    let sourceListener: (() => void) | undefined;
    let removed = false;
    const adapter = new PublicSceneModelAdapter({
      getSnapshot: () => current,
      subscribe: (listener) => {
        sourceListener = listener;
        return () => {
          removed = true;
        };
      },
    });
    const received: Parameters<SceneModelListener>[0][] = [];
    const remove = adapter.subscribe((model) => received.push(model));
    const initial = adapter.getSnapshot();

    sourceListener?.();
    expect(received).toEqual([]);

    current = Object.freeze({
      ...current,
      publicWorld: Object.freeze({
        ...current.publicWorld,
        worldRevision: 2,
        weather: 'CLEAR',
      }),
    });
    sourceListener?.();
    expect(received).toHaveLength(1);
    expect(received[0]).not.toBe(initial);
    expect(received[0]?.weather).toBe('CLEAR');

    remove();
    expect(removed).toBe(true);
  });
});
