import type {
  BiologicalObservationKind,
  ConnectionState,
  ENGINE_CONTRACT_VERSION,
  EntityKind,
  EnvironmentalObservationKind,
  EvidenceStatus,
  InterventionTarget,
  InterventionTypeId,
  LightBand,
  MagnitudeBand,
  ObserverRole,
  OutcomeStatus,
  PeerPresence,
  PlaybackCue,
  PlaybackStatus,
  PROTOCOL_VERSION,
  RoomPhase,
  SeatId,
  StudyOutcome,
  TerrainType,
  TimeBand,
  Trend,
  WeatherType,
  WetnessBand,
} from './constants';

export interface PlayerSessionProjection {
  readonly seatId: SeatId;
  readonly role: ObserverRole | 'UNASSIGNED';
  readonly connection: ConnectionState;
  readonly lobbyReady: boolean;
  readonly advanceReady: boolean;
  readonly watchComplete: boolean;
  readonly continueReady: boolean;
  readonly capacityRemaining: number;
}

export interface StudyEntityProjection {
  readonly contentId: string;
  readonly entityKind: EntityKind;
  readonly commonName: string;
  readonly scientificName?: string;
  readonly shortDescription: string;
  readonly sourceIds: readonly string[];
}

export interface StudySourceProjection {
  readonly sourceId: string;
  readonly title: string;
  readonly year: number;
  readonly locatorUrl?: string;
}

export interface InterventionToolProjection {
  readonly typeId: InterventionTypeId;
  readonly role: ObserverRole;
  readonly target: InterventionTarget;
  readonly capacityCost: number;
  readonly playerText: string;
  readonly eligibleTargetIds: readonly string[];
}

export interface StudyProjection {
  readonly studyId: 'study.jp-paddy.living-paddy';
  readonly title: string;
  readonly researchQuestion: string;
  readonly observationPeriodDays: number;
  readonly entityCatalog: ReadonlyMap<string, StudyEntityProjection>;
  readonly sources: ReadonlyMap<string, StudySourceProjection>;
  readonly interventionCatalog: ReadonlyMap<string, InterventionToolProjection>;
}

/** Zero-based coordinate within the Vertical Slice 7x7 public grid. */
export interface HexCoordinate {
  readonly column: number;
  readonly row: number;
}

export interface VisibleEntityGroup {
  readonly groupId: string;
  readonly contentId: string;
}

export interface PublicCellProjection {
  readonly coordinate: HexCoordinate;
  readonly terrain: TerrainType;
  readonly wetnessBand: WetnessBand;
  readonly lightBand: LightBand;
  readonly visibleEntityGroups: readonly VisibleEntityGroup[];
  readonly publicCues: readonly string[];
}

export interface ImmutablePublicWorld {
  readonly worldRevision: number;
  readonly cells: ReadonlyMap<string, PublicCellProjection>;
  readonly weather: WeatherType;
  readonly timeBand: TimeBand;
}

export interface EnvironmentalReading {
  readonly observationId: string;
  readonly day: number;
  readonly cellId?: string;
  readonly kind: EnvironmentalObservationKind;
  readonly band: string;
  readonly trend: Trend;
  readonly text: string;
}

export interface EnvironmentalPrivateProjection {
  readonly reportRevision: number;
  readonly readings: readonly EnvironmentalReading[];
}

export interface BiologicalObservation {
  readonly observationId: string;
  readonly day: number;
  readonly cellId?: string;
  readonly contentId?: string;
  readonly kind: BiologicalObservationKind;
  readonly trend: Trend;
  readonly text: string;
}

export interface BiologicalPrivateProjection {
  readonly reportRevision: number;
  readonly observations: readonly BiologicalObservation[];
}

export interface InterventionProjection {
  readonly interventionId: string;
  readonly typeId: InterventionTypeId;
  readonly targetId: string;
  readonly authorSeatId: SeatId;
  readonly capacityCost: number;
}

export interface HypothesisProjection {
  readonly hypothesisId: string;
  readonly authorSeatId: SeatId;
  readonly text: string;
  readonly tags: readonly string[];
  readonly createdDay: number;
  readonly status: EvidenceStatus;
}

export interface SharedObservationProjection {
  readonly observationId: string;
  readonly sharedBySeatId: SeatId;
  readonly day: number;
  readonly kind: string;
  readonly trend: Trend;
  readonly text: string;
}

export interface NotebookProjection {
  readonly hypotheses: ReadonlyMap<string, HypothesisProjection>;
  readonly sharedObservations: ReadonlyMap<string, SharedObservationProjection>;
  readonly discoveredRelationshipIds: readonly string[];
}

export interface PlaybackEvent {
  readonly eventId: string;
  readonly ordinal: number;
  readonly cue: PlaybackCue;
  readonly actorGroupId?: string;
  readonly targetGroupId?: string;
  readonly actorContentId?: string;
  readonly targetContentId?: string;
  readonly fromCellId?: string;
  readonly toCellId?: string;
  readonly magnitudeBand?: MagnitudeBand;
}

export interface PlaybackProjection {
  readonly playbackId: string;
  readonly day: number;
  readonly status: PlaybackStatus;
  readonly events: readonly PlaybackEvent[];
}

export interface OutcomeProjection {
  readonly status: OutcomeStatus;
  readonly outcome: StudyOutcome;
  readonly summary: string;
  readonly reasonIds: readonly string[];
  readonly abstractionIds: readonly string[];
  readonly sourceIds: readonly string[];
}

/** Readonly structural contract of the complete client-decodable room state. */
export interface TerrariumRoomStateProjection {
  readonly protocolVersion: typeof PROTOCOL_VERSION;
  readonly contentHash: string;
  readonly engineContractVersion: typeof ENGINE_CONTRACT_VERSION;
  readonly revision: number;
  readonly phase: RoomPhase;
  readonly peerPresence: PeerPresence;
  readonly day: number;
  readonly study: StudyProjection;
  readonly participants: ReadonlyMap<string, PlayerSessionProjection>;
  readonly publicWorld: ImmutablePublicWorld;
  readonly pendingInterventions: ReadonlyMap<string, InterventionProjection>;
  readonly notebook: NotebookProjection;
  readonly playback: PlaybackProjection;
  readonly outcome: OutcomeProjection;
  readonly environmentalPrivate?: EnvironmentalPrivateProjection;
  readonly biologicalPrivate?: BiologicalPrivateProjection;
}

/** Immutable snapshot boundary consumed by React and Phaser adapters. */
export interface ClientProjection {
  readonly revision: number;
  readonly phase: RoomPhase;
  readonly peerPresence: PeerPresence;
  readonly day: number;
  readonly study: StudyProjection;
  readonly participants: ReadonlyMap<string, PlayerSessionProjection>;
  readonly publicWorld: ImmutablePublicWorld;
  readonly pendingInterventions: ReadonlyMap<string, InterventionProjection>;
  readonly mySession: PlayerSessionProjection;
  readonly myPrivateReport?: EnvironmentalPrivateProjection | BiologicalPrivateProjection;
  readonly notebook: NotebookProjection;
  readonly playback: PlaybackProjection;
  readonly outcome: OutcomeProjection;
}
