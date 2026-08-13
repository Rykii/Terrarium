import { cloneCanonical, deepFreeze } from './canonical.js';
import { SimulationInvariantError } from './errors.js';
import { finalizeDomainEvents, type PendingDomainEvent } from './events.js';
import {
  assertAcceptedInterventions,
  assertLiveSimulationState,
  assertSimulationState,
  resolveEnvironmentBand,
} from './invariants.js';
import { canonicalStringCompare } from './ids.js';
import { applyBoundedIntegerDeltas, compareFixedPoint, createFixedPoint } from './numbers.js';
import { DeterministicRng } from './rng.js';
import { createStudyEvaluation, normalizeAcceptedInterventions } from './state.js';
import {
  SIMULATION_STAGES,
  FIXED_POINT_SCALE,
  type AcceptedIntervention,
  type ActiveExclosureState,
  type ActiveRefugeState,
  type CellId,
  type DomainEvent,
  type EntityContentId,
  type EnvironmentVariableId,
  type FixedPoint,
  type HabitatSuitabilityState,
  type HexCellState,
  type OrganismGroupId,
  type ObservationDefinition,
  type ObservationHistoryEntry,
  type ObservationScalar,
  type PopulationGroupState,
  type PopulationProgressionStage,
  type ResolveDayResult,
  type SimulationStage,
  type SimulationState,
  type StudyEvaluation,
} from './types.js';

export type StageImplementation =
  | 'NO_OP'
  | 'INTERVENTION_APPLICATION'
  | 'ENVIRONMENT_PROGRESSION'
  | 'HABITAT_SUITABILITY'
  | 'ORGANISM_MOVEMENT'
  | 'POPULATION_PROGRESSION'
  | 'EFFECT_EXPIRATION'
  | 'STUDY_EVALUATION'
  | 'OBSERVATION_DERIVATION'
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
  readonly population?: FixedPoint;
  readonly cellId?: CellId;
}

interface StageDelta {
  readonly environment?: readonly EnvironmentDelta[];
  readonly populations?: readonly PopulationDelta[];
  readonly activeRefuges?: readonly ActiveRefugeState[];
  readonly activeExclosures?: readonly ActiveExclosureState[];
  readonly habitatSuitability?: readonly HabitatSuitabilityState[];
  readonly observationHistory?: readonly ObservationHistoryEntry[];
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
  assertAcceptedInterventions(state, normalizedInterventions);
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
    assertLiveSimulationState(workingState);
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
      return interventionApplicationProcessor;
    case 'HABITAT_SUITABILITY':
      return habitatSuitabilityProcessor;
    case 'ORGANISM_MOVEMENT':
      return organismMovementProcessor;
    case 'ECOLOGICAL_FEEDBACK':
      return effectExpirationProcessor;
    case 'FEEDING':
    case 'PREDATION':
    case 'PHYSIOLOGICAL_STRESS':
    case 'DETRITUS_DECOMPOSITION':
    case 'VEGETATION_GROWTH':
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
    case 'OBSERVATION_DERIVATION':
      return observationDerivationProcessor;
    case 'DOMAIN_EVENT_FINALIZATION':
      return eventFinalizationProcessor;
  }
}

function interventionApplicationProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void rng;
  const definitions = new Map(
    snapshot.content.interventions.map((definition) => [definition.interventionTypeId, definition]),
  );
  const cellById = new Map(snapshot.world.cells.map((cell) => [cell.cellId, cell]));
  const groupById = new Map(snapshot.populations.map((group) => [group.groupId, group]));
  const activeRefuges = [...snapshot.activeRefuges];
  const activeExclosures = [...snapshot.activeExclosures];
  const events: PendingDomainEvent[] = [];

  for (const intervention of context.acceptedInterventions) {
    const definition = definitions.get(intervention.interventionTypeId);
    if (definition === undefined) {
      throw new SimulationInvariantError(
        'REFERENCE_MISSING',
        'acceptedIntervention.interventionTypeId',
        `missing ${intervention.interventionTypeId}`,
      );
    }
    for (const effect of definition.effects) {
      if (effect.kind === 'PLACE_REFUGE') {
        if (!('targetCellId' in intervention)) {
          throw invalidResolution('PLACE_REFUGE requires targetCellId');
        }
        activeRefuges.push({
          interventionId: intervention.interventionId,
          cellId: intervention.targetCellId,
          beneficiaryContentIds: effect.beneficiaryContentIds,
          suitabilityBonus: effect.suitabilityBonus,
          activeThroughDay: calculateActiveThroughDay(
            context.resolutionDay,
            effect.durationDays,
            snapshot.content.observationPeriodDays,
          ),
        });
        events.push({
          stage: 'APPLY_ACCEPTED_INTERVENTIONS',
          kind: 'REFUGE_PLACED',
          visibility: 'PUBLIC_CANDIDATE',
          payload: {
            interventionId: intervention.interventionId,
            cellId: intervention.targetCellId,
            suitabilityBonus: effect.suitabilityBonus.value,
            durationDays: effect.durationDays,
          },
        });
      } else if (effect.kind === 'PLACE_EXCLOSURE') {
        if (!('targetCellId' in intervention)) {
          throw invalidResolution('PLACE_EXCLOSURE requires targetCellId');
        }
        activeExclosures.push({
          interventionId: intervention.interventionId,
          cellId: intervention.targetCellId,
          excludedContentIds: effect.excludedContentIds,
          activeThroughDay: calculateActiveThroughDay(
            context.resolutionDay,
            effect.durationDays,
            snapshot.content.observationPeriodDays,
          ),
        });
        events.push({
          stage: 'APPLY_ACCEPTED_INTERVENTIONS',
          kind: 'EXCLOSURE_PLACED',
          visibility: 'PUBLIC_CANDIDATE',
          payload: {
            interventionId: intervention.interventionId,
            cellId: intervention.targetCellId,
            durationDays: effect.durationDays,
          },
        });
      }
    }
  }

  activeRefuges.sort((left, right) =>
    canonicalStringCompare(left.interventionId, right.interventionId),
  );
  activeExclosures.sort((left, right) =>
    canonicalStringCompare(left.interventionId, right.interventionId),
  );

  const environmentDeltas = new Map<
    string,
    { readonly cell: HexCellState; readonly variableId: EnvironmentVariableId; deltas: number[] }
  >();
  const populationDeltas = new Map<OrganismGroupId, number[]>();
  const relocationByGroup = new Map<OrganismGroupId, CellId>();

  for (const intervention of context.acceptedInterventions) {
    const definition = definitions.get(intervention.interventionTypeId);
    if (definition === undefined) {
      throw invalidResolution(`missing definition ${intervention.interventionTypeId}`);
    }
    for (const effect of definition.effects) {
      switch (effect.kind) {
        case 'CHANGE_ENVIRONMENT': {
          const targetCells =
            effect.target === 'ALL_CELLS'
              ? snapshot.world.cells
              : 'targetCellId' in intervention
                ? [cellById.get(intervention.targetCellId)]
                : [];
          for (const cell of targetCells) {
            if (cell === undefined) {
              throw invalidResolution('environment effect target cell is missing');
            }
            const key = `${cell.cellId}\u0000${effect.variableId}`;
            const pending = environmentDeltas.get(key) ?? {
              cell,
              variableId: effect.variableId,
              deltas: [],
            };
            pending.deltas.push(effect.delta.value);
            environmentDeltas.set(key, pending);
          }
          break;
        }
        case 'CHANGE_POPULATION': {
          const targetGroups =
            effect.target === 'ALL_GROUPS'
              ? snapshot.populations.filter(({ contentId }) => contentId === effect.contentId)
              : 'targetGroupId' in intervention
                ? [groupById.get(intervention.targetGroupId)]
                : [];
          for (const group of targetGroups) {
            if (group === undefined || group.contentId !== effect.contentId) {
              throw invalidResolution(
                `population effect target must reference ${effect.contentId}`,
              );
            }
            const pending = populationDeltas.get(group.groupId) ?? [];
            pending.push(effect.delta.value);
            populationDeltas.set(group.groupId, pending);
          }
          break;
        }
        case 'RELOCATE_GROUP': {
          if (!('targetGroupId' in intervention)) {
            throw invalidResolution('RELOCATE_GROUP requires targetGroupId');
          }
          const group = groupById.get(intervention.targetGroupId);
          if (group === undefined) {
            throw invalidResolution(`missing target group ${intervention.targetGroupId}`);
          }
          if (group.cellId === intervention.destinationCellId) {
            throw invalidResolution('relocation destination must differ from the current cell');
          }
          if (isCellExcluded(activeExclosures, group.contentId, intervention.destinationCellId)) {
            throw invalidResolution('relocation destination is blocked by an active exclosure');
          }
          if (relocationByGroup.has(group.groupId)) {
            throw invalidResolution(`group ${group.groupId} cannot be relocated twice in one day`);
          }
          relocationByGroup.set(group.groupId, intervention.destinationCellId);
          events.push({
            stage: 'APPLY_ACCEPTED_INTERVENTIONS',
            kind: 'ORGANISM_MOVED',
            visibility: 'PUBLIC_CANDIDATE',
            payload: {
              groupId: group.groupId,
              contentId: group.contentId,
              fromCellId: group.cellId,
              toCellId: intervention.destinationCellId,
            },
          });
          break;
        }
        case 'PLACE_REFUGE':
        case 'PLACE_EXCLOSURE':
          break;
      }
    }
  }

  const environmentUpdates: EnvironmentDelta[] = [];
  for (const { cell, variableId, deltas } of environmentDeltas.values()) {
    const current = cell.environment.find((value) => value.variableId === variableId);
    const definition = snapshot.content.environmentVariables.find(
      (variable) => variable.variableId === variableId,
    );
    if (current === undefined || definition === undefined) {
      throw invalidResolution(`missing environment value ${cell.cellId}/${variableId}`);
    }
    const nextValue = createFixedPoint(
      applyBoundedIntegerDeltas(
        current.value.value,
        deltas,
        definition.minimum.value,
        definition.maximum.value,
        `intervention.${cell.cellId}.${variableId}`,
      ),
      definition.unit,
    );
    if (nextValue.value === current.value.value) {
      continue;
    }
    const nextBand = resolveEnvironmentBand(definition, nextValue);
    environmentUpdates.push({
      cellId: cell.cellId,
      variableId,
      value: nextValue,
      band: nextBand,
    });
    events.push({
      stage: 'APPLY_ACCEPTED_INTERVENTIONS',
      kind: 'ENVIRONMENT_CHANGED',
      visibility: 'PUBLIC_CANDIDATE',
      payload: {
        variableId,
        cellId: cell.cellId,
        fromBand: current.band,
        toBand: nextBand,
      },
    });
  }

  const populationUpdates: PopulationDelta[] = [];
  for (const group of snapshot.populations) {
    const deltas = populationDeltas.get(group.groupId);
    const destinationCellId = relocationByGroup.get(group.groupId);
    if (deltas === undefined && destinationCellId === undefined) {
      continue;
    }
    const population =
      deltas === undefined
        ? undefined
        : createFixedPoint(
            applyBoundedIntegerDeltas(
              group.population.value,
              deltas,
              0,
              Number.MAX_SAFE_INTEGER,
              `intervention.population.${group.groupId}`,
            ),
            'population_milli',
          );
    populationUpdates.push({
      groupId: group.groupId,
      ...(population === undefined ? {} : { population }),
      ...(destinationCellId === undefined ? {} : { cellId: destinationCellId }),
    });
    if (population !== undefined && population.value !== group.population.value) {
      events.push({
        stage: 'APPLY_ACCEPTED_INTERVENTIONS',
        kind: 'POPULATION_CHANGED',
        visibility: 'PUBLIC_CANDIDATE',
        payload: {
          groupId: group.groupId,
          cellId: destinationCellId ?? group.cellId,
          fromPopulation: group.population.value,
          toPopulation: population.value,
        },
      });
    }
  }

  return {
    delta: {
      environment: environmentUpdates,
      populations: populationUpdates,
      activeRefuges,
      activeExclosures,
    },
    events,
  };
}

function habitatSuitabilityProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  return {
    delta: {
      habitatSuitability: deriveHabitatSuitability(snapshot.populations, snapshot.activeRefuges),
    },
    events: [],
  };
}

function organismMovementProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  const suitabilityByKey = new Map(
    snapshot.habitatSuitability.map((entry) => [
      `${entry.groupId}\u0000${entry.cellId}`,
      entry.score.value,
    ]),
  );
  const cellsById = new Map(snapshot.world.cells.map((cell) => [cell.cellId, cell]));
  const deltas: PopulationDelta[] = [];
  const events: PendingDomainEvent[] = [];

  for (const group of snapshot.populations) {
    if (group.population.value === 0) {
      continue;
    }
    const currentCell = cellsById.get(group.cellId);
    if (currentCell === undefined) {
      throw invalidResolution(`missing current cell ${group.cellId}`);
    }
    const currentScore = suitabilityByKey.get(`${group.groupId}\u0000${group.cellId}`) ?? 0;
    const candidateCells = adjacentCells(currentCell, snapshot.world.cells)
      .filter((cell) => !isCellExcluded(snapshot.activeExclosures, group.contentId, cell.cellId))
      .map((cell) => ({
        cell,
        score: suitabilityByKey.get(`${group.groupId}\u0000${cell.cellId}`) ?? 0,
      }))
      .filter(({ score }) => score > currentScore)
      .sort(
        (left, right) =>
          right.score - left.score || canonicalStringCompare(left.cell.cellId, right.cell.cellId),
      );
    const destination = candidateCells[0]?.cell;
    if (destination === undefined) {
      continue;
    }
    deltas.push({ groupId: group.groupId, cellId: destination.cellId });
    events.push({
      stage: 'ORGANISM_MOVEMENT',
      kind: 'ORGANISM_MOVED',
      visibility: 'PUBLIC_CANDIDATE',
      payload: {
        groupId: group.groupId,
        contentId: group.contentId,
        fromCellId: group.cellId,
        toCellId: destination.cellId,
      },
    });
  }

  return { delta: { populations: deltas }, events };
}

function effectExpirationProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  const expiredRefuges = snapshot.activeRefuges.filter(
    ({ activeThroughDay }) => activeThroughDay <= context.resolutionDay,
  );
  const expiredExclosures = snapshot.activeExclosures.filter(
    ({ activeThroughDay }) => activeThroughDay <= context.resolutionDay,
  );
  if (expiredRefuges.length === 0 && expiredExclosures.length === 0) {
    return EMPTY_STAGE_RESULT;
  }
  const activeRefuges = snapshot.activeRefuges.filter(
    ({ activeThroughDay }) => activeThroughDay > context.resolutionDay,
  );
  const activeExclosures = snapshot.activeExclosures.filter(
    ({ activeThroughDay }) => activeThroughDay > context.resolutionDay,
  );
  const events: PendingDomainEvent[] = [
    ...expiredRefuges.map((refuge): PendingDomainEvent => ({
      stage: 'ECOLOGICAL_FEEDBACK',
      kind: 'INTERVENTION_EFFECT_EXPIRED',
      visibility: 'PUBLIC_CANDIDATE',
      payload: {
        interventionId: refuge.interventionId,
        cellId: refuge.cellId,
        effectKind: 'REFUGE',
      },
    })),
    ...expiredExclosures.map((exclosure): PendingDomainEvent => ({
      stage: 'ECOLOGICAL_FEEDBACK',
      kind: 'INTERVENTION_EFFECT_EXPIRED',
      visibility: 'PUBLIC_CANDIDATE',
      payload: {
        interventionId: exclosure.interventionId,
        cellId: exclosure.cellId,
        effectKind: 'EXCLOSURE',
      },
    })),
  ];
  return {
    delta: {
      activeRefuges,
      activeExclosures,
      habitatSuitability: deriveHabitatSuitability(snapshot.populations, activeRefuges),
    },
    events,
  };
}

function deriveHabitatSuitability(
  populations: readonly PopulationGroupState[],
  refuges: readonly ActiveRefugeState[],
): readonly HabitatSuitabilityState[] {
  const bonusByKey = new Map<string, number[]>();
  for (const group of populations) {
    for (const refuge of refuges) {
      if (!refuge.beneficiaryContentIds.includes(group.contentId)) {
        continue;
      }
      const key = `${group.groupId}\u0000${refuge.cellId}`;
      const bonuses = bonusByKey.get(key) ?? [];
      bonuses.push(refuge.suitabilityBonus.value);
      bonusByKey.set(key, bonuses);
    }
  }

  return [...bonusByKey.entries()]
    .sort(([left], [right]) => canonicalStringCompare(left, right))
    .map(([key, bonuses]) => {
      const separator = key.indexOf('\u0000');
      const groupId = key.slice(0, separator) as OrganismGroupId;
      const cellId = key.slice(separator + 1) as CellId;
      return {
        groupId,
        cellId,
        score: createFixedPoint(
          applyBoundedIntegerDeltas(0, bonuses, 0, 1_000, `suitability.${key}`),
          'ratio',
        ),
      };
    });
}

function isCellExcluded(
  exclosures: readonly ActiveExclosureState[],
  contentId: EntityContentId,
  cellId: CellId,
): boolean {
  return exclosures.some(
    (exclosure) => exclosure.cellId === cellId && exclosure.excludedContentIds.includes(contentId),
  );
}

function adjacentCells(
  origin: HexCellState,
  cells: readonly HexCellState[],
): readonly HexCellState[] {
  const { column, row } = origin.coordinate;
  const columnOffsets: readonly (readonly [number, number])[] =
    row % 2 === 0
      ? [
          [-1, -1],
          [0, -1],
          [-1, 0],
          [1, 0],
          [-1, 1],
          [0, 1],
        ]
      : [
          [0, -1],
          [1, -1],
          [-1, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ];
  const coordinateKeys = new Set(
    columnOffsets.map(([columnOffset, rowOffset]) => `${column + columnOffset},${row + rowOffset}`),
  );
  return cells
    .filter((cell) => coordinateKeys.has(`${cell.coordinate.column},${cell.coordinate.row}`))
    .sort((left, right) => canonicalStringCompare(left.cellId, right.cellId));
}

function calculateActiveThroughDay(
  resolutionDay: number,
  durationDays: number,
  observationPeriodDays: number,
): number {
  const requested = BigInt(resolutionDay) + BigInt(durationDays) - 1n;
  const lastResolutionDay = BigInt(observationPeriodDays - 1);
  return Number(requested < lastResolutionDay ? requested : lastResolutionDay);
}

function invalidResolution(message: string): SimulationInvariantError {
  return new SimulationInvariantError('STATE_INVALID', 'resolution.interventions', message);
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

function observationDerivationProcessor(
  snapshot: Readonly<SimulationState>,
  context: StageContext,
  rng: DeterministicRng,
): StageResult {
  void context.acceptedInterventions;
  void rng;
  if (snapshot.day !== context.resolutionDay + 1) {
    throw new SimulationInvariantError(
      'STATE_INVALID',
      'resolution.observations.day',
      'stage 14 must observe the post-study-evaluation N+1 state',
    );
  }

  const historyById = new Map(
    snapshot.observationHistory.map((entry) => [entry.observationId, entry]),
  );
  const events: PendingDomainEvent[] = [];
  for (const definition of snapshot.content.observations) {
    const previous = historyById.get(definition.observationId);
    if (
      previous !== undefined &&
      context.resolutionDay - previous.lastEmittedDay <= definition.cooldownDays
    ) {
      continue;
    }

    const matches = matchingObservationContexts(snapshot, definition);
    if (matches.length === 0) {
      continue;
    }
    const subjectId = observationSubjectId(definition);
    for (const cellId of matches) {
      events.push({
        stage: 'OBSERVATION_DERIVATION',
        kind: 'OBSERVATION_CANDIDATE',
        visibility: 'ROLE_CANDIDATE',
        payload: {
          role: definition.role,
          signalId: definition.signalId,
          ...(subjectId === undefined ? {} : { subjectId }),
          ...(cellId === undefined ? {} : { cellId }),
        },
      });
    }
    historyById.set(definition.observationId, {
      observationId: definition.observationId,
      lastEmittedDay: context.resolutionDay,
    });
  }

  return {
    delta: {
      observationHistory: [...historyById.values()].sort((left, right) =>
        canonicalStringCompare(left.observationId, right.observationId),
      ),
    },
    events,
  };
}

function matchingObservationContexts(
  snapshot: Readonly<SimulationState>,
  definition: ObservationDefinition,
): readonly (CellId | undefined)[] {
  if (definition.trigger.kind === 'ALWAYS') {
    return [undefined];
  }
  const trigger = definition.trigger;
  const perCell = [trigger.left, trigger.right].some(
    (scalar) => scalar.kind === 'ENVIRONMENT' && scalar.scope === 'EACH_CELL',
  );
  const contexts: readonly (CellId | undefined)[] = perCell
    ? snapshot.world.cells.map(({ cellId }) => cellId)
    : [undefined];
  return contexts.filter((cellId) => {
    const left = evaluateObservationScalar(snapshot, trigger.left, cellId);
    const right = evaluateObservationScalar(snapshot, trigger.right, cellId);
    const comparison = compareFixedPoint(left, right);
    switch (trigger.operator) {
      case 'LT':
        return comparison < 0;
      case 'LTE':
        return comparison <= 0;
      case 'EQ':
        return comparison === 0;
      case 'GTE':
        return comparison >= 0;
      case 'GT':
        return comparison > 0;
    }
  });
}

function evaluateObservationScalar(
  snapshot: Readonly<SimulationState>,
  scalar: ObservationScalar,
  cellId: CellId | undefined,
): FixedPoint {
  switch (scalar.kind) {
    case 'CONSTANT':
      return scalar.quantity;
    case 'ENVIRONMENT': {
      const variable = snapshot.content.environmentVariables.find(
        ({ variableId }) => variableId === scalar.variableId,
      );
      if (variable === undefined) {
        throw invalidObservation(`missing environment definition ${scalar.variableId}`);
      }
      if (scalar.scope === 'EACH_CELL') {
        if (cellId === undefined) {
          throw invalidObservation('EACH_CELL scalar requires a cell context');
        }
        const value = snapshot.world.cells
          .find((cell) => cell.cellId === cellId)
          ?.environment.find(({ variableId }) => variableId === scalar.variableId)?.value;
        if (value === undefined) {
          throw invalidObservation(`missing ${cellId}/${scalar.variableId}`);
        }
        return value;
      }
      const values = snapshot.world.cells.map((cell) => {
        const value = cell.environment.find(({ variableId }) => variableId === scalar.variableId)
          ?.value.value;
        if (value === undefined) {
          throw invalidObservation(`missing ${cell.cellId}/${scalar.variableId}`);
        }
        return value;
      });
      return createFixedPoint(truncatedIntegerAverage(values), variable.unit);
    }
    case 'POPULATION':
      return createFixedPoint(
        sumSafeIntegers(
          snapshot.populations
            .filter(({ contentId }) => contentId === scalar.contentId)
            .map(({ population }) => population.value),
          `population ${scalar.contentId}`,
        ),
        'population_milli',
      );
    case 'DAY':
      return createFixedPoint(
        safeBigIntToNumber(BigInt(snapshot.day) * BigInt(FIXED_POINT_SCALE), 'day'),
        'day',
      );
  }
}

function observationSubjectId(
  definition: ObservationDefinition,
): EnvironmentVariableId | EntityContentId | undefined {
  if (definition.trigger.kind === 'ALWAYS') {
    return undefined;
  }
  for (const scalar of [definition.trigger.left, definition.trigger.right]) {
    if (scalar.kind === 'ENVIRONMENT') {
      return scalar.variableId;
    }
    if (scalar.kind === 'POPULATION') {
      return scalar.contentId;
    }
  }
  return undefined;
}

/** BigInt division truncates toward zero, making negative and positive averages explicit. */
function truncatedIntegerAverage(values: readonly number[]): number {
  if (values.length === 0) {
    throw invalidObservation('WORLD_AVERAGE requires at least one cell');
  }
  const total = values.reduce((sum, value) => sum + BigInt(value), 0n);
  return safeBigIntToNumber(total / BigInt(values.length), 'world average');
}

function sumSafeIntegers(values: readonly number[], subject: string): number {
  return safeBigIntToNumber(
    values.reduce((sum, value) => sum + BigInt(value), 0n),
    subject,
  );
}

function safeBigIntToNumber(value: bigint, subject: string): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) {
    throw invalidObservation(`${subject} exceeds the safe-integer range`);
  }
  return result;
}

function invalidObservation(message: string): SimulationInvariantError {
  return new SimulationInvariantError('STATE_INVALID', 'resolution.observations', message);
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
            return update === undefined
              ? group
              : {
                  ...group,
                  ...(update.population === undefined ? {} : { population: update.population }),
                  ...(update.cellId === undefined ? {} : { cellId: update.cellId }),
                };
          }),
    activeRefuges: delta.activeRefuges ?? state.activeRefuges,
    activeExclosures: delta.activeExclosures ?? state.activeExclosures,
    habitatSuitability: delta.habitatSuitability ?? state.habitatSuitability,
    observationHistory: delta.observationHistory ?? state.observationHistory,
  };
  return nextState;
}

function implementationFor(stage: SimulationStage): StageImplementation {
  switch (stage) {
    case 'APPLY_ACCEPTED_INTERVENTIONS':
      return 'INTERVENTION_APPLICATION';
    case 'HABITAT_SUITABILITY':
      return 'HABITAT_SUITABILITY';
    case 'ORGANISM_MOVEMENT':
      return 'ORGANISM_MOVEMENT';
    case 'ECOLOGICAL_FEEDBACK':
      return 'EFFECT_EXPIRATION';
    case 'FEEDING':
    case 'PREDATION':
    case 'PHYSIOLOGICAL_STRESS':
    case 'DETRITUS_DECOMPOSITION':
    case 'VEGETATION_GROWTH':
    case 'HYPOTHESIS_EVIDENCE_EVALUATION':
      return 'NO_OP';
    case 'HYDROLOGY_ENVIRONMENT':
      return 'ENVIRONMENT_PROGRESSION';
    case 'REPRODUCTION':
    case 'MORTALITY':
      return 'POPULATION_PROGRESSION';
    case 'STUDY_EVALUATION':
      return 'STUDY_EVALUATION';
    case 'OBSERVATION_DERIVATION':
      return 'OBSERVATION_DERIVATION';
    case 'DOMAIN_EVENT_FINALIZATION':
      return 'EVENT_FINALIZATION';
  }
}
