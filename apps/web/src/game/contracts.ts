import type {
  ClientProjection,
  ImmutablePublicWorld,
  PlaybackProjection,
  PublicCellProjection,
} from '@terrarium/game-protocol/client';

export const HEX_GRID_WIDTH = 7;
export const HEX_GRID_HEIGHT = 7;

export interface WorldRenderSnapshot {
  readonly publicWorld: ImmutablePublicWorld;
  readonly playback: PlaybackProjection;
}

export interface WorldSnapshotSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): WorldRenderSnapshot;
}

export interface ClientProjectionSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ClientProjection;
}

export interface HexSceneCell {
  readonly cellId: string;
  readonly coordinate: PublicCellProjection['coordinate'];
  readonly terrain: PublicCellProjection['terrain'];
  readonly wetnessBand: PublicCellProjection['wetnessBand'];
  readonly lightBand: PublicCellProjection['lightBand'];
  readonly visibleEntityGroups: PublicCellProjection['visibleEntityGroups'];
  readonly publicCues: readonly string[];
}

export interface SceneEntityGroup {
  readonly groupId: string;
  readonly contentId: string;
  readonly cellId: string;
}

/** Public-only model shared by Phaser and the synchronized DOM semantic grid adapter. */
export interface HexSceneModel {
  readonly worldRevision: number;
  readonly weather: ImmutablePublicWorld['weather'];
  readonly timeBand: ImmutablePublicWorld['timeBand'];
  readonly cells: readonly HexSceneCell[];
  readonly cellsById: ReadonlyMap<string, HexSceneCell>;
  readonly groups: readonly SceneEntityGroup[];
}

export type SceneModelListener = (model: HexSceneModel) => void;

export interface SceneModelAdapter {
  subscribe(listener: SceneModelListener): () => void;
  getSnapshot(): HexSceneModel;
}
