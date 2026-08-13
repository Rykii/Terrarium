import { deepFreeze } from './canonical.js';
import { canonicalStringCompare } from './ids.js';
import {
  assertSimulationContent,
  assertSimulationState,
  resolveEnvironmentBand,
} from './invariants.js';
import { createFixedPoint } from './numbers.js';
import {
  ENGINE_CONTRACT_VERSION,
  type AcceptedIntervention,
  type EnvironmentProgressionRule,
  type EnvironmentVariableDefinition,
  type InitialWorld,
  type PopulationProgressionRule,
  type SimulationContent,
  type SimulationSeed,
  type SimulationState,
  type StudyEvaluation,
} from './types.js';

const STUDY_OPEN_REASON = 'reason.core.observation-period-open';
const STUDY_COMPLETE_REASON = 'reason.core.observation-period-complete';

/** Creates a validated, canonically ordered, immutable live simulation state. */
export function createSimulation(
  content: SimulationContent,
  initial: InitialWorld,
  seed: SimulationSeed,
): SimulationState {
  const normalizedContent = normalizeContent(content);
  assertSimulationContent(normalizedContent);
  const evaluation = createStudyEvaluation(initial.day, normalizedContent.observationPeriodDays);
  const variableById = new Map(
    normalizedContent.environmentVariables.map((definition) => [definition.variableId, definition]),
  );

  const state: SimulationState = {
    engineContractVersion: ENGINE_CONTRACT_VERSION,
    seed,
    day: initial.day,
    content: normalizedContent,
    world: {
      layout: initial.layout,
      width: initial.width,
      height: initial.height,
      cells: [...initial.cells]
        .sort((left, right) => canonicalStringCompare(left.cellId, right.cellId))
        .map((cell) => ({
          cellId: cell.cellId,
          coordinate: { ...cell.coordinate },
          terrain: cell.terrain,
          environment: [...cell.environment]
            .sort((left, right) => canonicalStringCompare(left.variableId, right.variableId))
            .map((environment) => {
              const definition = variableById.get(environment.variableId);
              return {
                variableId: environment.variableId,
                value: cloneFixedPoint(environment.value),
                band:
                  definition === undefined
                    ? 'INVALID'
                    : resolveEnvironmentBand(definition, environment.value),
              };
            }),
        })),
    },
    populations: [...initial.populations]
      .sort((left, right) => canonicalStringCompare(left.groupId, right.groupId))
      .map((group) => ({
        groupId: group.groupId,
        contentId: group.contentId,
        cellId: group.cellId,
        population: cloneFixedPoint(group.population),
      })),
    studyEvaluation: evaluation,
  };

  assertSimulationState(state);
  return deepFreeze(state) as SimulationState;
}

export function normalizeAcceptedInterventions(
  interventions: readonly AcceptedIntervention[],
): readonly AcceptedIntervention[] {
  return interventions
    .map((intervention) => ({
      seatId: intervention.seatId,
      interventionId: intervention.interventionId,
      interventionTypeId: intervention.interventionTypeId,
      targetId: intervention.targetId,
      parameters: intervention.parameters
        .map(({ parameterId, value }) => ({ parameterId, value }))
        .sort((left, right) => canonicalStringCompare(left.parameterId, right.parameterId)),
    }))
    .sort(
      (left, right) =>
        canonicalStringCompare(left.seatId, right.seatId) ||
        canonicalStringCompare(left.interventionId, right.interventionId),
    );
}

export function createStudyEvaluation(day: number, observationPeriodDays: number): StudyEvaluation {
  const terminal = day >= observationPeriodDays;
  return {
    terminal,
    outcome: 'INCONCLUSIVE',
    reasonIds: [terminal ? STUDY_COMPLETE_REASON : STUDY_OPEN_REASON],
  };
}

function normalizeContent(content: SimulationContent): SimulationContent {
  return {
    schemaVersion: content.schemaVersion,
    engineContractVersion: content.engineContractVersion,
    contentHash: content.contentHash,
    studyId: content.studyId,
    observationPeriodDays: content.observationPeriodDays,
    environmentVariables: [...content.environmentVariables]
      .sort((left, right) => canonicalStringCompare(left.variableId, right.variableId))
      .map(normalizeEnvironmentVariable),
    environmentProgressions: [...content.environmentProgressions]
      .sort((left, right) => canonicalStringCompare(left.ruleId, right.ruleId))
      .map(normalizeEnvironmentProgression),
    populationProgressions: [...content.populationProgressions]
      .sort((left, right) => canonicalStringCompare(left.ruleId, right.ruleId))
      .map(normalizePopulationProgression),
  };
}

function normalizeEnvironmentVariable(
  definition: EnvironmentVariableDefinition,
): EnvironmentVariableDefinition {
  return {
    variableId: definition.variableId,
    unit: definition.unit,
    minimum: cloneFixedPoint(definition.minimum),
    maximum: cloneFixedPoint(definition.maximum),
    bands: [...definition.bands]
      .sort(
        (left, right) =>
          (left.maximumInclusive.value === right.maximumInclusive.value
            ? 0
            : left.maximumInclusive.value < right.maximumInclusive.value
              ? -1
              : 1) || canonicalStringCompare(left.band, right.band),
      )
      .map((band) => ({
        band: band.band,
        maximumInclusive: cloneFixedPoint(band.maximumInclusive),
      })),
  };
}

function normalizeEnvironmentProgression(
  rule: EnvironmentProgressionRule,
): EnvironmentProgressionRule {
  return {
    ruleId: rule.ruleId,
    variableId: rule.variableId,
    targetCellIds: [...rule.targetCellIds].sort(canonicalStringCompare),
    deltaPerDay: cloneFixedPoint(rule.deltaPerDay),
  };
}

function normalizePopulationProgression(
  rule: PopulationProgressionRule,
): PopulationProgressionRule {
  return {
    ruleId: rule.ruleId,
    stage: rule.stage,
    targetContentId: rule.targetContentId,
    magnitudePerDay: cloneFixedPoint(rule.magnitudePerDay),
    minimumPopulation: cloneFixedPoint(rule.minimumPopulation),
    maximumPopulation: cloneFixedPoint(rule.maximumPopulation),
  };
}

function cloneFixedPoint(value: {
  readonly value: number;
  readonly unit: Parameters<typeof createFixedPoint>[1];
}) {
  return createFixedPoint(value.value, value.unit);
}
