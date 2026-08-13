export const ENGINE_CONTRACT_VERSION = 1 as const;
export const HEX_WORLD_WIDTH = 7 as const;
export const HEX_WORLD_HEIGHT = 7 as const;
export const FIXED_POINT_SCALE = 1_000 as const;
export const PROBABILITY_SCALE_PPM = 1_000_000 as const;

export type SimulationSeed = string;
export type Sha256Hash = string;
export type StudyId = `study.${string}.${string}`;
export type CellId = `cell.${string}.${string}`;
export type EntityContentId = `organism.${string}.${string}`;
export type OrganismGroupId = `group.${string}.${string}`;
export type EnvironmentVariableId = `environment.${string}.${string}`;
export type RuleId = `rule.${string}.${string}`;
export type InterventionId = `intervention.${string}.${string}`;
export type InterventionTypeId = `intervention-type.${string}.${string}`;
export type HypothesisId = `hypothesis.${string}.${string}`;
export type ParameterId = `parameter.${string}.${string}`;
export type ReasonId = `reason.${string}.${string}`;
export type DomainEventId = `d${number}-s${number}-n${number}`;

export type ObserverRole = 'ENVIRONMENTAL' | 'BIOLOGICAL';
export type SeatId = 'SEAT_A' | 'SEAT_B';

export type FixedPointUnit = 'ratio' | 'mm' | 'celsius_milli' | 'energy' | 'population_milli';

export interface FixedPoint {
  readonly value: number;
  readonly scale: typeof FIXED_POINT_SCALE;
  readonly unit: FixedPointUnit;
}

export type Terrain = 'SHALLOW_WATER' | 'MUD' | 'RICE' | 'BANK' | 'DITCH' | 'VEGETATION';

export interface HexCoordinate {
  readonly column: number;
  readonly row: number;
}

export interface EnvironmentBandDefinition {
  readonly band: string;
  readonly maximumInclusive: FixedPoint;
}

export interface EnvironmentVariableDefinition {
  readonly variableId: EnvironmentVariableId;
  readonly unit: FixedPointUnit;
  readonly minimum: FixedPoint;
  readonly maximum: FixedPoint;
  readonly bands: readonly EnvironmentBandDefinition[];
}

export interface EnvironmentProgressionRule {
  readonly ruleId: RuleId;
  readonly variableId: EnvironmentVariableId;
  readonly targetCellIds: readonly CellId[];
  readonly deltaPerDay: FixedPoint;
}

export type PopulationProgressionStage = 'REPRODUCTION' | 'MORTALITY';

export interface PopulationProgressionRule {
  readonly ruleId: RuleId;
  readonly stage: PopulationProgressionStage;
  readonly targetContentId: EntityContentId;
  readonly magnitudePerDay: FixedPoint;
  readonly minimumPopulation: FixedPoint;
  readonly maximumPopulation: FixedPoint;
}

export interface SimulationContent {
  readonly schemaVersion: 1;
  readonly engineContractVersion: typeof ENGINE_CONTRACT_VERSION;
  readonly contentHash: Sha256Hash;
  readonly studyId: StudyId;
  readonly observationPeriodDays: number;
  readonly environmentVariables: readonly EnvironmentVariableDefinition[];
  readonly environmentProgressions: readonly EnvironmentProgressionRule[];
  readonly populationProgressions: readonly PopulationProgressionRule[];
}

export interface InitialEnvironmentValue {
  readonly variableId: EnvironmentVariableId;
  readonly value: FixedPoint;
}

export interface InitialHexCell {
  readonly cellId: CellId;
  readonly coordinate: HexCoordinate;
  readonly terrain: Terrain;
  readonly environment: readonly InitialEnvironmentValue[];
}

export interface InitialPopulationGroup {
  readonly groupId: OrganismGroupId;
  readonly contentId: EntityContentId;
  readonly cellId: CellId;
  readonly population: FixedPoint;
}

export interface InitialWorld {
  readonly day: number;
  readonly layout: 'HEX_ODD_R';
  readonly width: typeof HEX_WORLD_WIDTH;
  readonly height: typeof HEX_WORLD_HEIGHT;
  readonly cells: readonly InitialHexCell[];
  readonly populations: readonly InitialPopulationGroup[];
}

export interface EnvironmentValueState {
  readonly variableId: EnvironmentVariableId;
  readonly value: FixedPoint;
  readonly band: string;
}

export interface HexCellState {
  readonly cellId: CellId;
  readonly coordinate: HexCoordinate;
  readonly terrain: Terrain;
  readonly environment: readonly EnvironmentValueState[];
}

export interface HexWorldState {
  readonly layout: 'HEX_ODD_R';
  readonly width: typeof HEX_WORLD_WIDTH;
  readonly height: typeof HEX_WORLD_HEIGHT;
  readonly cells: readonly HexCellState[];
}

export interface PopulationGroupState {
  readonly groupId: OrganismGroupId;
  readonly contentId: EntityContentId;
  readonly cellId: CellId;
  readonly population: FixedPoint;
}

export type StudyOutcome = 'STABLE' | 'RECOVERING' | 'DECLINING' | 'COLLAPSED' | 'INCONCLUSIVE';

export interface StudyEvaluation {
  readonly terminal: boolean;
  readonly outcome: StudyOutcome;
  readonly reasonIds: readonly ReasonId[];
}

export interface SimulationState {
  readonly engineContractVersion: typeof ENGINE_CONTRACT_VERSION;
  readonly seed: SimulationSeed;
  readonly day: number;
  readonly content: SimulationContent;
  readonly world: HexWorldState;
  readonly populations: readonly PopulationGroupState[];
  readonly studyEvaluation: StudyEvaluation;
}

export interface InterventionParameter {
  readonly parameterId: ParameterId;
  readonly value: number;
}

/** A command that has already passed transport, role, phase, and capacity checks. */
export interface AcceptedIntervention {
  readonly seatId: SeatId;
  readonly interventionId: InterventionId;
  readonly interventionTypeId: InterventionTypeId;
  readonly targetId: string;
  readonly parameters: readonly InterventionParameter[];
}

export const SIMULATION_STAGES = [
  'APPLY_ACCEPTED_INTERVENTIONS',
  'HYDROLOGY_ENVIRONMENT',
  'HABITAT_SUITABILITY',
  'ORGANISM_MOVEMENT',
  'FEEDING',
  'PREDATION',
  'PHYSIOLOGICAL_STRESS',
  'REPRODUCTION',
  'MORTALITY',
  'DETRITUS_DECOMPOSITION',
  'VEGETATION_GROWTH',
  'ECOLOGICAL_FEEDBACK',
  'STUDY_EVALUATION',
  'OBSERVATION_DERIVATION',
  'HYPOTHESIS_EVIDENCE_EVALUATION',
  'DOMAIN_EVENT_FINALIZATION',
] as const;

export type SimulationStage = (typeof SIMULATION_STAGES)[number];

export interface RandomKey {
  readonly day: number;
  readonly stage: SimulationStage;
  readonly ruleId: RuleId;
  readonly subjectId: string;
  readonly purpose: string;
  readonly ordinal: number;
}

export type EventVisibility = 'PUBLIC_CANDIDATE' | 'ROLE_CANDIDATE' | 'INTERNAL';

export interface DomainEventPayloadByKind {
  readonly ENVIRONMENT_CHANGED: {
    readonly variableId: EnvironmentVariableId;
    readonly cellId: CellId;
    readonly fromBand: string;
    readonly toBand: string;
  };
  readonly ORGANISM_MOVED: {
    readonly groupId: OrganismGroupId;
    readonly contentId: EntityContentId;
    readonly fromCellId: CellId;
    readonly toCellId: CellId;
  };
  readonly FEEDING_OCCURRED: {
    readonly actorGroupId: OrganismGroupId;
    readonly targetGroupId: OrganismGroupId;
    readonly cellId: CellId;
    readonly magnitude: number;
  };
  readonly PREDATION_OCCURRED: {
    readonly actorGroupId: OrganismGroupId;
    readonly targetGroupId: OrganismGroupId;
    readonly cellId: CellId;
    readonly magnitude: number;
  };
  readonly STRESS_CHANGED: {
    readonly groupId: OrganismGroupId;
    readonly causeId: string;
    readonly fromBand: string;
    readonly toBand: string;
  };
  readonly REPRODUCTION_OCCURRED: {
    readonly groupId: OrganismGroupId;
    readonly cellId: CellId;
    readonly magnitude: number;
  };
  readonly MORTALITY_OCCURRED: {
    readonly groupId: OrganismGroupId;
    readonly cellId: CellId;
    readonly magnitude: number;
  };
  readonly DECOMPOSITION_OCCURRED: {
    readonly cellId: CellId;
    readonly magnitude: number;
  };
  readonly VEGETATION_CHANGED: {
    readonly contentId: EntityContentId;
    readonly cellId: CellId;
    readonly fromBand: string;
    readonly toBand: string;
  };
  readonly STUDY_EVALUATED: {
    readonly outcome: StudyOutcome;
    readonly reasonIds: readonly ReasonId[];
  };
  readonly OBSERVATION_CANDIDATE: {
    readonly role: ObserverRole;
    readonly signalId: string;
    readonly subjectId?: string;
    readonly cellId?: string;
  };
  readonly EVIDENCE_EVALUATED: {
    readonly hypothesisId: HypothesisId;
    readonly status:
      'INSUFFICIENT' | 'CONTRADICTED' | 'WEAKLY_SUPPORTED' | 'SUPPORTED' | 'STRONGLY_SUPPORTED';
  };
}

export type DomainEventKind = keyof DomainEventPayloadByKind;

export type DomainEvent = {
  readonly [K in DomainEventKind]: Readonly<{
    eventId: DomainEventId;
    eventHash: Sha256Hash;
    day: number;
    stage: SimulationStage;
    ordinal: number;
    kind: K;
    visibility: EventVisibility;
    payload: Readonly<DomainEventPayloadByKind[K]>;
  }>;
}[DomainEventKind];

export interface ResolveDayResult {
  readonly state: SimulationState;
  readonly events: readonly DomainEvent[];
  readonly studyEvaluation: StudyEvaluation;
}

/**
 * An in-memory full-state boundary for an atomic live-room commit.
 * It is intentionally not a durable save, resume payload, or migration format.
 */
export interface LiveSimulationCheckpoint {
  readonly kind: 'LIVE_SIMULATION_CHECKPOINT';
  readonly stateHash: Sha256Hash;
  readonly state: SimulationState;
}
