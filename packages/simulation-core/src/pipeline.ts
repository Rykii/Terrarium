import { cloneCanonical, deepFreeze } from './canonical.js';
import { SimulationInvariantError } from './errors.js';
import { finalizeDomainEvents, type PendingDomainEvent } from './events.js';
import {
  assertAcceptedInterventions,
  assertSimulationState,
  resolveEnvironmentBand,
} from './invariants.js';
import { applyBoundedIntegerDeltas, createFixedPoint } from './numbers.js';
import { DeterministicRng } from './rng.js';
import { createStudyEvaluation, normalizeAcceptedInterventions } from './state.js';
import {
  SIMULATION_STAGES,
  type AcceptedIntervention,
  type CellId,
  type DomainEvent,
  type EnvironmentVariableId,
  type FixedPoint,
  type OrganismGroupId,
  type PopulationProgressionStage,
  type ResolveDayResult,
  type SimulationStage,
  type SimulationState,
  type StudyEvaluation,
} from './types.js';

export type StageImplementation =
  | 'NO_OP'
  | 'ENVIRONMENT_PROGRESSION'
  | 'POPULATION_PROGRESSION'
  | 'STUDY_EVALUATION'
  | 'EVENT_FINALIZATION';

export interface ResolutionStageDescriptor {
  readonly number: number;
  readonly stage: SimulationStage;
  readonly implementation: StageImplementation;
}

/** Frozen public ordering contract for the complete daily resolver. */
export const RESOLUTION_PIPELINE: readonly ResolutionStageDescriptor[] = deepFreeze(
  SIMULATION_STAGES.map((stage, index) => ({
    number: index + 1,
    stage,
    implementation: implementationFor(stage),
  })),
);

interface StageContext {
  readonly resolutionDay: number;
  readonly acceptedInterventions: readonly AcceptedIntervention[];
}

interface EnvironmentDelta {
  readonly cellId: CellId;
  readonly variableId: EnvironmentVariableId;
  readonly value: FixedPoint;
  readonly band: string;
}

interface PopulationDelta {
  readonly groupId: OrganismGroupId;
  readonly population: FixedPoint;
}

interface StageDelta {
  readonly environment?: readonly EnvironmentDelta[];
  readonly populations?: readonly PopulationDelta[];
  readonly day?: number;
  readonly studyEvaluation?: StudyEvaluation;
}

interface StageResult {
  readonly delta: StageDelta;
  readonly events: readonly PendingDomainEvent[];
  readonly finalizeEvents?: true;
}

type StageProcessor = (
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
) => StageResult;

const EMPTY_STAGE_RESULT: StageResult = deepFreeze({ delta: {}, events: [] });
const FINALIZATION_STAGE_RESULT: StageResult = deepFreeze({
  delta: {},
  events: [],
  finalizeEvents: true,
});

/** Resolves one observation day without mutating the caller's state or interventions. */
export function resolveDay(
  state: Readonly<SimulationState>,
  acceptedInterventions: readonly AcceptedIntervention[],
): ResolveDayResult {
  assertSimulationState(state);
  if (state.studyEvaluation.terminal) {
    throw new SimulationInvariantError(
      'RESOLUTION_COMPLETE',
      'state.studyEvaluation',
      'a terminal study cannot resolve another day',
    );
  }

  const normalizedInterventions = normalizeAcceptedInterventions(acceptedInterventions);
  assertAcceptedInterventions(normalizedInterventions);
  const context: StageContext = {
    resolutionDay: state.day,
    acceptedInterventions: normalizedInterventions,
  };
  const rng = new DeterministicRng(state.seed);
  let workingState = cloneCanonical(state) as SimulationState;
  const pendingEvents: PendingDomainEvent[] = [];
  let finalizedEvents: readonly DomainEvent[] | undefined;

  for (const descriptor of RESOLUTION_PIPELINE) {
    const result = processorFor(descriptor.stage)(workingState, context, rng);
    workingState = applyStageDelta(workingState, result.delta);
    pendingEvents.push(...result.events);
    if (result.finalizeEvents === true) {
      finalizedEvents = finalizeDomainEvents(context.resolutionDay, pendingEvents);
    }
    assertSimulationState(workingState);
  }

  if (finalizedEvents === undefined) {
    throw new SimulationInvariantError(
      'STATE_INVALID',
      'resolution.pipeline',
      'domain event finalization stage did not run',
    );
  }
  const finalizedState = deepFreeze(workingState) as SimulationState;
  return deepFreeze({
    state: finalizedState,
    events: finalizedEvents,
    studyEvaluation: finalizedState.studyEvaluation,
  }) as ResolveDayResult;
}

function processorFor(stage: SimulationStage): StageProcessor {
  switch (stage) {
    case 'APPLY_ACCEPTED_INTERVENTIONS':
    case 'HABITAT_SUITABILITY':
    case 'ORGANISM_MOVEMENT':
    case 'FEEDING':
    case 'PREDATION':
    case 'PHYSIOLOGICAL_STRESS':
    case 'DETRITUS_DECOMPOSITION':
    case 'VEGETATION_GROWTH':
    case 'ECOLOGICAL_FEEDBACK':
    case 'OBSERVATION_DERIVATION':
    case 'HYPOTHESIS_EVIDENCE_EVALUATION':
      return noOpProcessor;
    case 'HYDROLOGY_ENVIRONMENT':
      return environmentProgressionProcessor;
    case 'REPRODUCTION':
      return reproductionProcessor;
    case 'MORTALITY':
      return mortalityProcessor;
    case 'STUDY_EVALUATION':
      return studyEvaluationProcessor;
    case 'DOMAIN_EVENT_FINALIZATION':
      return eventFinalizationProcessor;
  }
}

function noOpProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void snapshot;
  void context.acceptedInterventions;
  void rng;
  return EMPTY_STAGE_RESULT;
}

function eventFinalizationProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void snapshot;
  void context.acceptedInterventions;
  void rng;
  return FINALIZATION_STAGE_RESULT;
}

function environmentProgressionProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  const definitionById = new Map(
    snapshot.content.environmentVariables.map((definition) => [definition.variableId, definition]),
  );
  const rulesByTarget = new Map<string, number[]>();
  for (const rule of snapshot.content.environmentProgressions) {
    for (const cellId of rule.targetCellIds) {
      const key = `${cellId}\u0000${rule.variableId}`;
      const deltas = rulesByTarget.get(key) ?? [];
      deltas.push(rule.deltaPerDay.value);
      rulesByTarget.set(key, deltas);
    }
  }

  const deltas: EnvironmentDelta[] = [];
  const events: PendingDomainEvent[] = [];
  for (const cell of snapshot.world.cells) {
    for (const environment of cell.environment) {
      const configuredDeltas = rulesByTarget.get(`${cell.cellId}\u0000${environment.variableId}`);
      if (configuredDeltas === undefined) {
        continue;
      }
      const definition = definitionById.get(environment.variableId);
      if (definition === undefined) {
        throw new SimulationInvariantError(
          'REFERENCE_MISSING',
          'environmentProgression.variableId',
          `missing ${environment.variableId}`,
        );
      }
      const nextValue = createFixedPoint(
        applyBoundedIntegerDeltas(
          environment.value.value,
          configuredDeltas,
          definition.minimum.value,
          definition.maximum.value,
          `${cell.cellId}.${environment.variableId}`,
        ),
        definition.unit,
      );
      if (nextValue.value === environment.value.value) {
        continue;
      }
      const nextBand = resolveEnvironmentBand(definition, nextValue);
      deltas.push({
        cellId: cell.cellId,
        variableId: environment.variableId,
        value: nextValue,
        band: nextBand,
      });
      events.push({
        stage: 'HYDROLOGY_ENVIRONMENT',
        kind: 'ENVIRONMENT_CHANGED',
        visibility: 'PUBLIC_CANDIDATE',
        payload: {
          variableId: environment.variableId,
          cellId: cell.cellId,
          fromBand: environment.band,
          toBand: nextBand,
        },
      });
    }
  }

  return { delta: { environment: deltas }, events };
}

function reproductionProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  return populationProgressionProcessor(snapshot, context, rng, 'REPRODUCTION');
}

function mortalityProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  return populationProgressionProcessor(snapshot, context, rng, 'MORTALITY');
}

function populationProgressionProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
  stage: PopulationProgressionStage,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  const rules = snapshot.content.populationProgressions.filter((rule) => rule.stage === stage);
  const deltas: PopulationDelta[] = [];
  const events: PendingDomainEvent[] = [];

  for (const group of snapshot.populations) {
    const matching = rules.filter((rule) => rule.targetContentId === group.contentId);
    if (matching.length === 0) {
      continue;
    }
    const minimum = Math.max(...matching.map((rule) => rule.minimumPopulation.value));
    const maximum = Math.min(...matching.map((rule) => rule.maximumPopulation.value));
    const signedDeltas = matching.map((rule) =>
      stage === 'REPRODUCTION' ? rule.magnitudePerDay.value : -rule.magnitudePerDay.value,
    );
    const nextValue = applyBoundedIntegerDeltas(
      group.population.value,
      signedDeltas,
      minimum,
      maximum,
      `${stage}.${group.groupId}`,
    );
    if (nextValue === group.population.value) {
      continue;
    }

    const magnitude = Math.abs(nextValue - group.population.value);
    deltas.push({
      groupId: group.groupId,
      population: createFixedPoint(nextValue, 'population_milli'),
    });
    events.push(
      stage === 'REPRODUCTION'
        ? {
            stage,
            kind: 'REPRODUCTION_OCCURRED',
            visibility: 'PUBLIC_CANDIDATE',
            payload: { groupId: group.groupId, cellId: group.cellId, magnitude },
          }
        : {
            stage,
            kind: 'MORTALITY_OCCURRED',
            visibility: 'PUBLIC_CANDIDATE',
            payload: { groupId: group.groupId, cellId: group.cellId, magnitude },
          },
    );
  }

  return { delta: { populations: deltas }, events };
}

function studyEvaluationProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  const nextDay = snapshot.day + 1;
  const evaluation = createStudyEvaluation(nextDay, snapshot.content.observationPeriodDays);
  return {
    delta: { day: nextDay, studyEvaluation: evaluation },
    events: [
      {
        stage: 'STUDY_EVALUATION',
        kind: 'STUDY_EVALUATED',
        visibility: 'INTERNAL',
        payload: { outcome: evaluation.outcome, reasonIds: evaluation.reasonIds },
      },
    ],
  };
}

function applyStageDelta(state: SimulationState, delta: StageDelta): SimulationState {
  const environmentByKey = new Map(
    (delta.environment ?? []).map((entry) => [`${entry.cellId}\u0000${entry.variableId}`, entry]),
  );
  const populationById = new Map((delta.populations ?? []).map((entry) => [entry.groupId, entry]));

  const nextState: SimulationState = {
    ...state,
    ...(delta.day === undefined ? {} : { day: delta.day }),
    ...(delta.studyEvaluation === undefined ? {} : { studyEvaluation: delta.studyEvaluation }),
    world:
      environmentByKey.size === 0
        ? state.world
        : {
            ...state.world,
            cells: state.world.cells.map((cell) => ({
              ...cell,
              environment: cell.environment.map((environment) => {
                const update = environmentByKey.get(
                  `${cell.cellId}\u0000${environment.variableId}`,
                );
                return update === undefined
                  ? environment
                  : {
                      variableId: environment.variableId,
                      value: update.value,
                      band: update.band,
                    };
              }),
            })),
          },
    populations:
      populationById.size === 0
        ? state.populations
        : state.populations.map((group) => {
            const update = populationById.get(group.groupId);
            return update === undefined ? group : { ...group, population: update.population };
          }),
  };
  return nextState;
}

function implementationFor(stage: SimulationStage): StageImplementation {
  switch (stage) {
    case 'APPLY_ACCEPTED_INTERVENTIONS':
    case 'HABITAT_SUITABILITY':
    case 'ORGANISM_MOVEMENT':
    case 'FEEDING':
    case 'PREDATION':
    case 'PHYSIOLOGICAL_STRESS':
    case 'DETRITUS_DECOMPOSITION':
    case 'VEGETATION_GROWTH':
    case 'ECOLOGICAL_FEEDBACK':
    case 'OBSERVATION_DERIVATION':
    case 'HYPOTHESIS_EVIDENCE_EVALUATION':
      return 'NO_OP';
    case 'HYDROLOGY_ENVIRONMENT':
      return 'ENVIRONMENT_PROGRESSION';
    case 'REPRODUCTION':
    case 'MORTALITY':
      return 'POPULATION_PROGRESSION';
    case 'STUDY_EVALUATION':
      return 'STUDY_EVALUATION';
    case 'DOMAIN_EVENT_FINALIZATION':
      return 'EVENT_FINALIZATION';
  }
}
