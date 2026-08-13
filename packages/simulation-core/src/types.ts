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
export type ObservationDefinitionId = `observation.${string}.${string}`;
export type SignalId = `signal.${string}.${string}`;
export type HypothesisId = `hypothesis.${string}.${string}`;
export type ParameterId = `parameter.${string}.${string}`;
export type ReasonId = `reason.${string}.${string}`;
export type DomainEventId = `d${number}-s${number}-n${number}`;

export const INTERVENTION_TYPE_IDS = [
  'intervention.environment.irrigate-patch',
  'intervention.environment.drain-patch',
  'intervention.environment.shade-patch',
  'intervention.environment.no-intervention',
  'intervention.biological.relocate-cluster',
  'intervention.biological.place-refuge',
  'intervention.biological.temporary-exclosure',
  'intervention.biological.no-intervention',
] as const;

export type InterventionTypeId = (typeof INTERVENTION_TYPE_IDS)[number];
export type EnvironmentCellInterventionTypeId =
  | 'intervention.environment.irrigate-patch'
  | 'intervention.environment.drain-patch'
  | 'intervention.environment.shade-patch';
export type NoInterventionTypeId =
  'intervention.environment.no-intervention' | 'intervention.biological.no-intervention';

export type ObserverRole = 'ENVIRONMENTAL' | 'BIOLOGICAL';
export type SeatId = 'SEAT_A' | 'SEAT_B';

export type FixedPointUnit =
  'ratio' | 'mm' | 'celsius_milli' | 'energy' | 'population_milli' | 'day';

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

export interface InterventionNumericParameterDefinition {
  readonly parameterId: ParameterId;
  readonly minimum: number;
  readonly maximum: number;
  readonly step: number;
}

/** Exhaustive Vertical Slice compiler-to-core effect contract; it is not a script or buff model. */
export type InterventionEffectDefinition =
  | Readonly<{
      kind: 'CHANGE_ENVIRONMENT';
      variableId: EnvironmentVariableId;
      target: 'SELECTED_HEX' | 'ALL_CELLS';
      delta: FixedPoint;
    }>
  | Readonly<{
      kind: 'CHANGE_POPULATION';
      contentId: EntityContentId;
      target: 'SELECTED_GROUP' | 'ALL_GROUPS';
      delta: FixedPoint;
    }>
  | Readonly<{
      kind: 'RELOCATE_GROUP';
    }>
  | Readonly<{
      kind: 'PLACE_REFUGE';
      beneficiaryContentIds: readonly EntityContentId[];
      suitabilityBonus: FixedPoint;
      durationDays: number;
    }>
  | Readonly<{
      kind: 'PLACE_EXCLOSURE';
      excludedContentIds: readonly EntityContentId[];
      durationDays: number;
    }>;

export interface SimulationInterventionDefinition {
  readonly interventionTypeId: InterventionTypeId;
  readonly target: 'WORLD' | 'CELL' | 'ORGANISM_GROUP';
  readonly parameters: readonly InterventionNumericParameterDefinition[];
  readonly effects: readonly InterventionEffectDefinition[];
}

export type ObservationScalar =
  | Readonly<{ kind: 'CONSTANT'; quantity: FixedPoint }>
  | Readonly<{
      kind: 'ENVIRONMENT';
      variableId: EnvironmentVariableId;
      scope: 'WORLD_AVERAGE' | 'EACH_CELL';
    }>
  | Readonly<{ kind: 'POPULATION'; contentId: EntityContentId }>
  | Readonly<{ kind: 'DAY' }>;

export type ObservationTrigger =
  | Readonly<{ kind: 'ALWAYS' }>
  | Readonly<{
      kind: 'COMPARE';
      operator: 'LT' | 'LTE' | 'EQ' | 'GTE' | 'GT';
      left: ObservationScalar;
      right: ObservationScalar;
    }>;

/** Compiled, presentation-free input to deterministic stage 14 observation derivation. */
export interface ObservationDefinition {
  readonly observationId: ObservationDefinitionId;
  readonly role: ObserverRole;
  readonly signalId: SignalId;
  readonly trigger: ObservationTrigger;
  /** Full resolution days suppressed after an emission; zero permits the next day. */
  readonly cooldownDays: number;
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
  readonly interventions: readonly SimulationInterventionDefinition[];
  readonly observations: readonly ObservationDefinition[];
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

export interface ActiveRefugeState {
  readonly interventionId: InterventionId;
  readonly cellId: CellId;
  readonly beneficiaryContentIds: readonly EntityContentId[];
  readonly suitabilityBonus: FixedPoint;
  /** Inclusive resolution day on which this refuge is last active. */
  readonly activeThroughDay: number;
}

export interface ActiveExclosureState {
  readonly interventionId: InterventionId;
  readonly cellId: CellId;
  readonly excludedContentIds: readonly EntityContentId[];
  /** Inclusive resolution day on which this exclosure is last active. */
  readonly activeThroughDay: number;
}

export interface HabitatSuitabilityState {
  readonly groupId: OrganismGroupId;
  readonly cellId: CellId;
  readonly score: FixedPoint;
}

export interface ObservationHistoryEntry {
  readonly observationId: ObservationDefinitionId;
  /** Resolution day used by the finalized event, not the post-stage-13 state day. */
  readonly lastEmittedDay: number;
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
  readonly activeRefuges: readonly ActiveRefugeState[];
  readonly activeExclosures: readonly ActiveExclosureState[];
  readonly habitatSuitability: readonly HabitatSuitabilityState[];
  readonly observationHistory: readonly ObservationHistoryEntry[];
  readonly studyEvaluation: StudyEvaluation;
}

export interface InterventionNumericParameter {
  readonly parameterId: ParameterId;
  readonly value: number;
}

interface AcceptedInterventionBase<TType extends InterventionTypeId> {
  readonly seatId: SeatId;
  readonly interventionId: InterventionId;
  readonly interventionTypeId: TType;
  /** Server-validated, compiled integer parameter values only. */
  readonly parameters: readonly InterventionNumericParameter[];
}

/**
 * A command that has already passed transport, role, phase, and capacity checks on the server.
 * Core still checks stable IDs, live references, numeric bounds, uniqueness, and canonical order.
 */
export type AcceptedIntervention =
  | Readonly<
      AcceptedInterventionBase<EnvironmentCellInterventionTypeId> & {
        targetCellId: CellId;
      }
    >
  | Readonly<
      AcceptedInterventionBase<'intervention.biological.relocate-cluster'> & {
        targetGroupId: OrganismGroupId;
        destinationCellId: CellId;
      }
    >
  | Readonly<
      AcceptedInterventionBase<
        'intervention.biological.place-refuge' | 'intervention.biological.temporary-exclosure'
      > & {
        targetCellId: CellId;
      }
    >
  | Readonly<AcceptedInterventionBase<NoInterventionTypeId>>;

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
  readonly REFUGE_PLACED: {
    readonly interventionId: InterventionId;
    readonly cellId: CellId;
    readonly suitabilityBonus: number;
    readonly durationDays: number;
  };
  readonly EXCLOSURE_PLACED: {
    readonly interventionId: InterventionId;
    readonly cellId: CellId;
    readonly durationDays: number;
  };
  readonly POPULATION_CHANGED: {
    readonly groupId: OrganismGroupId;
    readonly cellId: CellId;
    readonly fromPopulation: number;
    readonly toPopulation: number;
  };
  readonly INTERVENTION_EFFECT_EXPIRED: {
    readonly interventionId: InterventionId;
    readonly cellId: CellId;
    readonly effectKind: 'REFUGE' | 'EXCLOSURE';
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
    readonly signalId: SignalId;
    readonly subjectId?: EnvironmentVariableId | EntityContentId;
    readonly cellId?: CellId;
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
