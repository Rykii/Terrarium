import { ArraySchema, MapSchema, Metadata, Schema, StateView, type, view } from '@colyseus/schema';

import {
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  STATE_VIEW_TAGS,
  STUDY_ID,
  type BiologicalObservationKind,
  type ConnectionState,
  type EntityKind,
  type EnvironmentalObservationKind,
  type EvidenceStatus,
  type InterventionTarget,
  type InterventionTypeId,
  type LightBand,
  type MagnitudeBand,
  type ObserverRole,
  type OutcomeStatus,
  type PeerPresence,
  type PlaybackCue,
  type PlaybackStatus,
  type RoomPhase,
  type SeatId,
  type StudyOutcome,
  type TerrainType,
  type TimeBand,
  type Trend,
  type WeatherType,
  type WetnessBand,
} from './constants';
import { protocolUnsignedIntegerSchema } from './validation';

export class PlayerSessionProjectionSchema extends Schema {
  @type('string') seatId: SeatId = 'SEAT_A';
  @type('string') role: ObserverRole | 'UNASSIGNED' = 'UNASSIGNED';
  @type('string') connection: ConnectionState = 'CONNECTED';
  @type('boolean') lobbyReady = false;
  @type('boolean') advanceReady = false;
  @type('boolean') watchComplete = false;
  @type('boolean') continueReady = false;
  @type('uint8') capacityRemaining = 2;
}

export class StudyEntityProjectionSchema extends Schema {
  @type('string') contentId = '';
  @type('string') entityKind: EntityKind = 'species';
  @type('string') commonName = '';
  @type('string') scientificName?: string;
  @type('string') shortDescription = '';
  @type(['string']) sourceIds = new ArraySchema<string>();
}

export class StudySourceProjectionSchema extends Schema {
  @type('string') sourceId = '';
  @type('string') title = '';
  @type('uint32') year = 0;
  @type('string') locatorUrl?: string;
}

export class InterventionToolProjectionSchema extends Schema {
  @type('string') typeId: InterventionTypeId = 'intervention.environment.no-intervention';
  @type('string') role: ObserverRole = 'ENVIRONMENTAL';
  @type('string') target: InterventionTarget = 'WORLD';
  @type('uint8') capacityCost = 0;
  @type('string') playerText = '';
  @type(['string']) eligibleTargetIds = new ArraySchema<string>();
}

export class StudyProjectionSchema extends Schema {
  @type('string') studyId: typeof STUDY_ID = STUDY_ID;
  @type('string') title = '';
  @type('string') researchQuestion = '';
  @type('uint32') observationPeriodDays = 4;
  @type({ map: StudyEntityProjectionSchema })
  entityCatalog = new MapSchema<StudyEntityProjectionSchema>();
  @type({ map: StudySourceProjectionSchema }) sources =
    new MapSchema<StudySourceProjectionSchema>();
  @type({ map: InterventionToolProjectionSchema })
  interventionCatalog = new MapSchema<InterventionToolProjectionSchema>();
}

/** Zero-based coordinate within the Vertical Slice 7x7 public grid. */
export class HexCoordinateSchema extends Schema {
  @type('uint8') column = 0;
  @type('uint8') row = 0;
}

/** A qualitative, publicly visible content group within one cell. */
export class VisibleEntityGroupSchema extends Schema {
  @type('string') groupId = '';
  @type('string') contentId = '';
}

export class PublicCellProjectionSchema extends Schema {
  @type(HexCoordinateSchema) coordinate = new HexCoordinateSchema();
  @type('string') terrain: TerrainType = 'MUD';
  @type('string') wetnessBand: WetnessBand = 'DAMP';
  @type('string') lightBand: LightBand = 'MIXED';
  @type([VisibleEntityGroupSchema])
  visibleEntityGroups = new ArraySchema<VisibleEntityGroupSchema>();
  @type(['string']) publicCues = new ArraySchema<string>();
}

export class PublicWorldProjectionSchema extends Schema {
  @type('number') worldRevision = 0;
  @type({ map: PublicCellProjectionSchema }) cells = new MapSchema<PublicCellProjectionSchema>();
  @type('string') weather: WeatherType = 'CLEAR';
  @type('string') timeBand: TimeBand = 'MORNING';
}

export class EnvironmentalReadingSchema extends Schema {
  @type('string') observationId = '';
  @type('uint32') day = 0;
  @type('string') cellId?: string;
  @type('string') kind: EnvironmentalObservationKind = 'WATER';
  @type('string') band = '';
  @type('string') trend: Trend = 'UNCERTAIN';
  @type('string') text = '';
}

export class EnvironmentalPrivateProjectionSchema extends Schema {
  @type('number') reportRevision = 0;
  @type([EnvironmentalReadingSchema]) readings = new ArraySchema<EnvironmentalReadingSchema>();
}

export class BiologicalObservationSchema extends Schema {
  @type('string') observationId = '';
  @type('uint32') day = 0;
  @type('string') cellId?: string;
  @type('string') contentId?: string;
  @type('string') kind: BiologicalObservationKind = 'POPULATION_TREND';
  @type('string') trend: Trend = 'UNCERTAIN';
  @type('string') text = '';
}

export class BiologicalPrivateProjectionSchema extends Schema {
  @type('number') reportRevision = 0;
  @type([BiologicalObservationSchema])
  observations = new ArraySchema<BiologicalObservationSchema>();
}

export class InterventionProjectionSchema extends Schema {
  @type('string') interventionId = '';
  @type('string') typeId: InterventionTypeId = 'intervention.environment.no-intervention';
  @type('string') targetId = '';
  @type('string') authorSeatId: SeatId = 'SEAT_A';
  @type('uint8') capacityCost = 0;
}

export class HypothesisProjectionSchema extends Schema {
  @type('string') hypothesisId = '';
  @type('string') authorSeatId: SeatId = 'SEAT_A';
  @type('string') text = '';
  @type(['string']) tags = new ArraySchema<string>();
  @type('uint32') createdDay = 0;
  @type('string') status: EvidenceStatus = 'INSUFFICIENT';
}

export class SharedObservationProjectionSchema extends Schema {
  @type('string') observationId = '';
  @type('string') sharedBySeatId: SeatId = 'SEAT_A';
  @type('uint32') day = 0;
  @type('string') kind = '';
  @type('string') trend: Trend = 'UNCERTAIN';
  @type('string') text = '';
}

export class NotebookProjectionSchema extends Schema {
  @type({ map: HypothesisProjectionSchema })
  hypotheses = new MapSchema<HypothesisProjectionSchema>();
  @type({ map: SharedObservationProjectionSchema })
  sharedObservations = new MapSchema<SharedObservationProjectionSchema>();
  @type(['string']) discoveredRelationshipIds = new ArraySchema<string>();
}

export class PlaybackEventSchema extends Schema {
  @type('string') eventId = '';
  @type('uint32') ordinal = 0;
  @type('string') cue: PlaybackCue = 'WATER_CHANGED';
  @type('string') actorGroupId?: string;
  @type('string') targetGroupId?: string;
  @type('string') actorContentId?: string;
  @type('string') targetContentId?: string;
  @type('string') fromCellId?: string;
  @type('string') toCellId?: string;
  @type('string') magnitudeBand?: MagnitudeBand;
}

export class PlaybackProjectionSchema extends Schema {
  @type('string') playbackId = '';
  @type('uint32') day = 0;
  @type('string') status: PlaybackStatus = 'NONE';
  @type([PlaybackEventSchema]) events = new ArraySchema<PlaybackEventSchema>();
}

export class OutcomeProjectionSchema extends Schema {
  @type('string') status: OutcomeStatus = 'NONE';
  @type('string') outcome: StudyOutcome = 'INCONCLUSIVE';
  @type('string') summary = '';
  @type(['string']) reasonIds = new ArraySchema<string>();
  @type(['string']) abstractionIds = new ArraySchema<string>();
  @type(['string']) sourceIds = new ArraySchema<string>();
}

export class TerrariumRoomState extends Schema {
  @type('uint32') protocolVersion: typeof PROTOCOL_VERSION = PROTOCOL_VERSION;
  @type('string') contentHash = '';
  @type('uint32') engineContractVersion: typeof ENGINE_CONTRACT_VERSION = ENGINE_CONTRACT_VERSION;
  @type('number') revision = 0;
  @type('string') phase: RoomPhase = 'WAITING';
  @type('string') peerPresence: PeerPresence = 'ACTIVE';
  @type('uint32') day = 1;
  @type(StudyProjectionSchema) study = new StudyProjectionSchema();
  @type({ map: PlayerSessionProjectionSchema })
  participants = new MapSchema<PlayerSessionProjectionSchema>();
  @type(PublicWorldProjectionSchema) publicWorld = new PublicWorldProjectionSchema();
  @type({ map: InterventionProjectionSchema })
  pendingInterventions = new MapSchema<InterventionProjectionSchema>();
  @type(NotebookProjectionSchema) notebook = new NotebookProjectionSchema();
  @type(PlaybackProjectionSchema) playback = new PlaybackProjectionSchema();
  @type(OutcomeProjectionSchema) outcome = new OutcomeProjectionSchema();

  // These must remain uninitialized in the no-argument constructor. A decoder
  // that did not receive a private field must observe structural absence.
  @view(STATE_VIEW_TAGS.ENVIRONMENTAL)
  @type(EnvironmentalPrivateProjectionSchema)
  environmentalPrivate?: EnvironmentalPrivateProjectionSchema;

  @view(STATE_VIEW_TAGS.BIOLOGICAL)
  @type(BiologicalPrivateProjectionSchema)
  biologicalPrivate?: BiologicalPrivateProjectionSchema;
}

/** Creates the server-side root with both private projections attached. */
export function createTerrariumRoomState(): TerrariumRoomState {
  const state = new TerrariumRoomState();
  state.environmentalPrivate = new EnvironmentalPrivateProjectionSchema();
  state.biologicalPrivate = new BiologicalPrivateProjectionSchema();
  return state;
}

export class RoleViewAlreadyBoundError extends Error {
  readonly code = 'ROLE_LOCKED' as const;

  constructor() {
    super('This StateView already has a locked observer role');
    this.name = 'RoleViewAlreadyBoundError';
  }
}

/** Creates the public-only view assigned to a newly joined, unassigned seat. */
export function createUnassignedStateView(): StateView {
  return new StateView();
}

export function getStateViewRole(
  clientView: StateView,
  state: TerrariumRoomState,
): ObserverRole | undefined {
  if (clientView.hasTag(state, STATE_VIEW_TAGS.ENVIRONMENTAL)) {
    return 'ENVIRONMENTAL';
  }
  if (clientView.hasTag(state, STATE_VIEW_TAGS.BIOLOGICAL)) {
    return 'BIOLOGICAL';
  }
  return undefined;
}

/**
 * Binds a role exactly once and includes the private collection reference that
 * @colyseus/schema 4.0.30 needs when adding a view after the initial snapshot.
 */
export function bindStateViewRole(
  clientView: StateView,
  state: TerrariumRoomState,
  role: ObserverRole,
): void {
  if (getStateViewRole(clientView, state) !== undefined) {
    throw new RoleViewAlreadyBoundError();
  }

  const tag = STATE_VIEW_TAGS[role];
  const privateRoot =
    role === 'ENVIRONMENTAL' ? state.environmentalPrivate : state.biologicalPrivate;
  if (privateRoot === undefined) {
    throw new TypeError('Server room state is missing its private projection');
  }

  clientView.add(state, tag);
  clientView.add(privateRoot);
  const reports =
    privateRoot instanceof EnvironmentalPrivateProjectionSchema
      ? privateRoot.readings
      : privateRoot.observations;
  clientView.add(reports);
  reports.forEach((report) => clientView.add(report));
}

export const ROOM_SCHEMA_CLASSES = [
  PlayerSessionProjectionSchema,
  StudyEntityProjectionSchema,
  StudySourceProjectionSchema,
  InterventionToolProjectionSchema,
  StudyProjectionSchema,
  HexCoordinateSchema,
  VisibleEntityGroupSchema,
  PublicCellProjectionSchema,
  PublicWorldProjectionSchema,
  EnvironmentalReadingSchema,
  EnvironmentalPrivateProjectionSchema,
  BiologicalObservationSchema,
  BiologicalPrivateProjectionSchema,
  InterventionProjectionSchema,
  HypothesisProjectionSchema,
  SharedObservationProjectionSchema,
  NotebookProjectionSchema,
  PlaybackEventSchema,
  PlaybackProjectionSchema,
  OutcomeProjectionSchema,
  TerrariumRoomState,
] as const;

export function getSchemaFieldCount(schemaClass: typeof Schema): number {
  return Object.keys(Metadata.getFields(schemaClass)).length;
}

/**
 * Fails before encoding if any synchronized number would be normalized by
 * Colyseus (`NaN`/Infinity), would lose integer precision, violates a bounded
 * wire type, or if the outcome status disagrees with the room phase. Call this
 * on the candidate projection before an atomic room-state commit.
 */
export function assertEncodableRoomState(root: TerrariumRoomState): void {
  if ((root.phase === 'COMPLETED') !== (root.outcome.status === 'FINAL')) {
    throw new TypeError('state.outcome.status must be FINAL exactly when phase is COMPLETED');
  }

  const visited = new WeakSet<object>();

  const visit = (value: unknown, path: string): void => {
    if (typeof value === 'number') {
      const result = protocolUnsignedIntegerSchema.safeParse(value);
      if (!result.success) {
        throw new TypeError(`${path} must be a finite, non-negative safe integer`);
      }
      return;
    }

    if (value === null || typeof value !== 'object' || visited.has(value)) {
      return;
    }
    visited.add(value);

    if (Schema.isSchema(value)) {
      if (value instanceof HexCoordinateSchema) {
        for (const axis of ['column', 'row'] as const) {
          const coordinate = value[axis];
          const result = protocolUnsignedIntegerSchema.safeParse(coordinate);
          if (!result.success || coordinate > 6) {
            throw new TypeError(`${path}.${axis} must be a safe integer from 0 through 6`);
          }
        }
      }

      if (value instanceof InterventionToolProjectionSchema && value.capacityCost > 255) {
        throw new TypeError(`${path}.capacityCost must be a safe integer from 0 through 255`);
      }

      for (const field of Object.keys(Metadata.getFields(value.constructor))) {
        visit((value as unknown as Record<string, unknown>)[field], `${path}.${field}`);
      }
      return;
    }

    if (value instanceof MapSchema) {
      value.forEach((entry, key) => visit(entry, `${path}[${JSON.stringify(key)}]`));
      return;
    }

    if (value instanceof ArraySchema) {
      value.forEach((entry, index) => visit(entry, `${path}[${index}]`));
    }
  };

  visit(root, 'state');
}
