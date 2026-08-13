import { SimulationInvariantError } from './errors.js';
import {
  assertCanonicalStringOrder,
  assertDomainId,
  assertSha256Hash,
  assertSimulationSeed,
  assertStableToken,
  assertUniqueStrings,
} from './ids.js';
import { assertFixedPoint, assertSafeInteger, compareFixedPoint } from './numbers.js';
import {
  ENGINE_CONTRACT_VERSION,
  HEX_WORLD_HEIGHT,
  HEX_WORLD_WIDTH,
  type AcceptedIntervention,
  type EnvironmentVariableDefinition,
  type FixedPoint,
  type SimulationContent,
  type SimulationState,
} from './types.js';

const TERRAIN_VALUES = new Set(['SHALLOW_WATER', 'MUD', 'RICE', 'BANK', 'DITCH', 'VEGETATION']);
const POPULATION_STAGES = ['REPRODUCTION', 'MORTALITY'] as const;
const POPULATION_STAGE_SET = new Set(POPULATION_STAGES);
const SEAT_IDS = new Set(['SEAT_A', 'SEAT_B']);
const STUDY_OUTCOMES = new Set(['STABLE', 'RECOVERING', 'DECLINING', 'COLLAPSED', 'INCONCLUSIVE']);

export function assertSimulationContent(content: SimulationContent): void {
  if (content.schemaVersion !== 1) {
    throw invalid('content.schemaVersion', 'must equal 1');
  }
  if (content.engineContractVersion !== ENGINE_CONTRACT_VERSION) {
    throw invalid('content.engineContractVersion', `must equal ${ENGINE_CONTRACT_VERSION}`);
  }
  assertSha256Hash(content.contentHash, 'content.contentHash');
  assertDomainId(content.studyId, 'content.studyId', 'study');
  assertSafeInteger(content.observationPeriodDays, 'content.observationPeriodDays', {
    minimum: 2,
  });

  const variableIds = content.environmentVariables.map(({ variableId }) => variableId);
  if (variableIds.length === 0) {
    throw invalid('content.environmentVariables', 'must contain at least one variable');
  }
  assertUniqueStrings(variableIds, 'content.environmentVariables');
  assertCanonicalStringOrder(variableIds, 'content.environmentVariables');
  for (const [index, definition] of content.environmentVariables.entries()) {
    assertEnvironmentVariable(definition, `content.environmentVariables[${index}]`);
  }

  const environmentRuleIds = content.environmentProgressions.map(({ ruleId }) => ruleId);
  assertUniqueStrings(environmentRuleIds, 'content.environmentProgressions');
  assertCanonicalStringOrder(environmentRuleIds, 'content.environmentProgressions');
  const variableById = new Map(
    content.environmentVariables.map((definition) => [definition.variableId, definition]),
  );
  for (const [index, rule] of content.environmentProgressions.entries()) {
    const path = `content.environmentProgressions[${index}]`;
    assertDomainId(rule.ruleId, `${path}.ruleId`, 'rule');
    assertDomainId(rule.variableId, `${path}.variableId`, 'environment');
    const variable = variableById.get(rule.variableId);
    if (variable === undefined) {
      throw missing(`${path}.variableId`, rule.variableId);
    }
    assertFixedPoint(rule.deltaPerDay, `${path}.deltaPerDay`, variable.unit);
    assertUniqueStrings(rule.targetCellIds, `${path}.targetCellIds`);
    assertCanonicalStringOrder(rule.targetCellIds, `${path}.targetCellIds`);
    for (const [cellIndex, cellId] of rule.targetCellIds.entries()) {
      assertDomainId(cellId, `${path}.targetCellIds[${cellIndex}]`, 'cell');
    }
  }

  const populationRuleIds = content.populationProgressions.map(({ ruleId }) => ruleId);
  assertUniqueStrings(populationRuleIds, 'content.populationProgressions');
  assertCanonicalStringOrder(populationRuleIds, 'content.populationProgressions');
  for (const [index, rule] of content.populationProgressions.entries()) {
    const path = `content.populationProgressions[${index}]`;
    assertDomainId(rule.ruleId, `${path}.ruleId`, 'rule');
    if (!POPULATION_STAGE_SET.has(rule.stage)) {
      throw invalid(`${path}.stage`, 'must be REPRODUCTION or MORTALITY');
    }
    assertDomainId(rule.targetContentId, `${path}.targetContentId`, 'organism');
    assertFixedPoint(rule.magnitudePerDay, `${path}.magnitudePerDay`, 'population_milli');
    assertSafeInteger(rule.magnitudePerDay.value, `${path}.magnitudePerDay.value`, { minimum: 0 });
    assertFixedPoint(rule.minimumPopulation, `${path}.minimumPopulation`, 'population_milli');
    assertFixedPoint(rule.maximumPopulation, `${path}.maximumPopulation`, 'population_milli');
    assertSafeInteger(rule.minimumPopulation.value, `${path}.minimumPopulation.value`, {
      minimum: 0,
    });
    assertSafeInteger(rule.maximumPopulation.value, `${path}.maximumPopulation.value`, {
      minimum: 0,
    });
    if (compareFixedPoint(rule.minimumPopulation, rule.maximumPopulation) > 0) {
      throw invalid(path, 'population minimum must not exceed maximum');
    }
  }

  for (const stage of POPULATION_STAGES) {
    const contentIds = new Set(
      content.populationProgressions
        .filter((rule) => rule.stage === stage)
        .map((rule) => rule.targetContentId),
    );
    for (const contentId of contentIds) {
      const matching = content.populationProgressions.filter(
        (rule) => rule.stage === stage && rule.targetContentId === contentId,
      );
      const minimum = Math.max(...matching.map((rule) => rule.minimumPopulation.value));
      const maximum = Math.min(...matching.map((rule) => rule.maximumPopulation.value));
      if (minimum > maximum) {
        throw invalid(
          'content.populationProgressions',
          `rules for ${stage}/${contentId} have incompatible bounds`,
        );
      }
    }
  }
}

export function assertSimulationState(state: Readonly<SimulationState>): void {
  if (state.engineContractVersion !== ENGINE_CONTRACT_VERSION) {
    throw invalid('state.engineContractVersion', `must equal ${ENGINE_CONTRACT_VERSION}`);
  }
  assertSimulationSeed(state.seed, 'state.seed');
  assertSimulationContent(state.content);
  assertSafeInteger(state.day, 'state.day', {
    minimum: 1,
    maximum: state.content.observationPeriodDays,
  });

  if (
    state.world.layout !== 'HEX_ODD_R' ||
    state.world.width !== HEX_WORLD_WIDTH ||
    state.world.height !== HEX_WORLD_HEIGHT
  ) {
    throw new SimulationInvariantError(
      'GRID_INVALID',
      'state.world',
      'must be a 7x7 HEX_ODD_R world',
    );
  }
  if (state.world.cells.length !== HEX_WORLD_WIDTH * HEX_WORLD_HEIGHT) {
    throw new SimulationInvariantError(
      'GRID_INVALID',
      'state.world.cells',
      `must contain exactly ${HEX_WORLD_WIDTH * HEX_WORLD_HEIGHT} cells`,
    );
  }

  const variableById = new Map(
    state.content.environmentVariables.map((definition) => [definition.variableId, definition]),
  );
  const expectedVariableIds = state.content.environmentVariables.map(
    ({ variableId }) => variableId,
  );
  const cellIds = state.world.cells.map(({ cellId }) => cellId);
  assertUniqueStrings(cellIds, 'state.world.cells');
  assertCanonicalStringOrder(cellIds, 'state.world.cells');
  const coordinateKeys = new Set<string>();

  for (const [index, cell] of state.world.cells.entries()) {
    const path = `state.world.cells[${index}]`;
    assertDomainId(cell.cellId, `${path}.cellId`, 'cell');
    assertSafeInteger(cell.coordinate.column, `${path}.coordinate.column`, {
      minimum: 0,
      maximum: HEX_WORLD_WIDTH - 1,
    });
    assertSafeInteger(cell.coordinate.row, `${path}.coordinate.row`, {
      minimum: 0,
      maximum: HEX_WORLD_HEIGHT - 1,
    });
    const coordinateKey = `${cell.coordinate.column},${cell.coordinate.row}`;
    if (coordinateKeys.has(coordinateKey)) {
      throw new SimulationInvariantError(
        'GRID_INVALID',
        `${path}.coordinate`,
        `duplicate coordinate ${coordinateKey}`,
      );
    }
    coordinateKeys.add(coordinateKey);
    if (!TERRAIN_VALUES.has(cell.terrain)) {
      throw invalid(`${path}.terrain`, 'must be a known terrain token');
    }

    const actualVariableIds = cell.environment.map(({ variableId }) => variableId);
    if (!sameStrings(actualVariableIds, expectedVariableIds)) {
      throw invalid(
        `${path}.environment`,
        'must contain every environment variable exactly once in canonical order',
      );
    }
    for (const [environmentIndex, environment] of cell.environment.entries()) {
      const environmentPath = `${path}.environment[${environmentIndex}]`;
      const definition = variableById.get(environment.variableId);
      if (definition === undefined) {
        throw missing(`${environmentPath}.variableId`, environment.variableId);
      }
      assertFixedPoint(environment.value, `${environmentPath}.value`, definition.unit);
      if (
        compareFixedPoint(environment.value, definition.minimum) < 0 ||
        compareFixedPoint(environment.value, definition.maximum) > 0
      ) {
        throw invalid(`${environmentPath}.value`, 'must be within its variable bounds');
      }
      const expectedBand = resolveEnvironmentBand(definition, environment.value);
      if (environment.band !== expectedBand) {
        throw invalid(`${environmentPath}.band`, `must equal derived band ${expectedBand}`);
      }
    }
  }

  const cellIdSet = new Set(cellIds);
  for (const [ruleIndex, rule] of state.content.environmentProgressions.entries()) {
    for (const [targetIndex, targetCellId] of rule.targetCellIds.entries()) {
      if (!cellIdSet.has(targetCellId)) {
        throw missing(
          `state.content.environmentProgressions[${ruleIndex}].targetCellIds[${targetIndex}]`,
          targetCellId,
        );
      }
    }
  }

  const populationIds = state.populations.map(({ groupId }) => groupId);
  if (populationIds.length === 0) {
    throw invalid('state.populations', 'must contain at least one population group');
  }
  assertUniqueStrings(populationIds, 'state.populations');
  assertCanonicalStringOrder(populationIds, 'state.populations');
  for (const [index, group] of state.populations.entries()) {
    const path = `state.populations[${index}]`;
    assertDomainId(group.groupId, `${path}.groupId`, 'group');
    assertDomainId(group.contentId, `${path}.contentId`, 'organism');
    assertDomainId(group.cellId, `${path}.cellId`, 'cell');
    if (!cellIdSet.has(group.cellId)) {
      throw missing(`${path}.cellId`, group.cellId);
    }
    assertFixedPoint(group.population, `${path}.population`, 'population_milli');
    assertSafeInteger(group.population.value, `${path}.population.value`, { minimum: 0 });
  }

  const populationContentIds = new Set(state.populations.map(({ contentId }) => contentId));
  for (const [index, rule] of state.content.populationProgressions.entries()) {
    if (!populationContentIds.has(rule.targetContentId)) {
      throw missing(
        `state.content.populationProgressions[${index}].targetContentId`,
        rule.targetContentId,
      );
    }
  }

  if (!STUDY_OUTCOMES.has(state.studyEvaluation.outcome)) {
    throw invalid('state.studyEvaluation.outcome', 'must be a known Study outcome');
  }
  const expectedTerminal = state.day >= state.content.observationPeriodDays;
  if (state.studyEvaluation.terminal !== expectedTerminal) {
    throw invalid(
      'state.studyEvaluation.terminal',
      'must reflect whether the observation period has ended',
    );
  }
  const reasonIds = state.studyEvaluation.reasonIds;
  assertUniqueStrings(reasonIds, 'state.studyEvaluation.reasonIds');
  assertCanonicalStringOrder(reasonIds, 'state.studyEvaluation.reasonIds');
  for (const [index, reasonId] of reasonIds.entries()) {
    assertDomainId(reasonId, `state.studyEvaluation.reasonIds[${index}]`, 'reason');
  }
}

export function assertAcceptedInterventions(interventions: readonly AcceptedIntervention[]): void {
  const orderingKeys = interventions.map(
    ({ seatId, interventionId }) => `${seatId}\u0000${interventionId}`,
  );
  assertUniqueStrings(
    interventions.map(({ interventionId }) => interventionId),
    'acceptedInterventions',
  );
  assertCanonicalStringOrder(orderingKeys, 'acceptedInterventions');

  for (const [index, intervention] of interventions.entries()) {
    const path = `acceptedInterventions[${index}]`;
    if (!SEAT_IDS.has(intervention.seatId)) {
      throw invalid(`${path}.seatId`, 'must be SEAT_A or SEAT_B');
    }
    assertDomainId(intervention.interventionId, `${path}.interventionId`, 'intervention');
    assertDomainId(
      intervention.interventionTypeId,
      `${path}.interventionTypeId`,
      'intervention-type',
    );
    assertDomainId(intervention.targetId, `${path}.targetId`);
    const parameterIds = intervention.parameters.map(({ parameterId }) => parameterId);
    assertUniqueStrings(parameterIds, `${path}.parameters`);
    assertCanonicalStringOrder(parameterIds, `${path}.parameters`);
    for (const [parameterIndex, parameter] of intervention.parameters.entries()) {
      assertDomainId(
        parameter.parameterId,
        `${path}.parameters[${parameterIndex}].parameterId`,
        'parameter',
      );
      assertSafeInteger(parameter.value, `${path}.parameters[${parameterIndex}].value`);
    }
  }
}

export function resolveEnvironmentBand(
  definition: EnvironmentVariableDefinition,
  value: FixedPoint,
): string {
  for (const band of definition.bands) {
    if (compareFixedPoint(value, band.maximumInclusive) <= 0) {
      return band.band;
    }
  }
  throw invalid('environment.band', 'value did not resolve to a configured band');
}

function assertEnvironmentVariable(definition: EnvironmentVariableDefinition, path: string): void {
  assertDomainId(definition.variableId, `${path}.variableId`, 'environment');
  assertFixedPoint(definition.minimum, `${path}.minimum`, definition.unit);
  assertFixedPoint(definition.maximum, `${path}.maximum`, definition.unit);
  if (compareFixedPoint(definition.minimum, definition.maximum) > 0) {
    throw invalid(path, 'minimum must not exceed maximum');
  }
  if (definition.bands.length === 0) {
    throw invalid(`${path}.bands`, 'must contain at least one band');
  }
  const bands = definition.bands.map(({ band }) => band);
  assertUniqueStrings(bands, `${path}.bands`);

  let previousMaximum: FixedPoint | undefined;
  for (const [index, band] of definition.bands.entries()) {
    const bandPath = `${path}.bands[${index}]`;
    assertStableToken(band.band, `${bandPath}.band`);
    assertFixedPoint(band.maximumInclusive, `${bandPath}.maximumInclusive`, definition.unit);
    if (
      compareFixedPoint(band.maximumInclusive, definition.minimum) < 0 ||
      compareFixedPoint(band.maximumInclusive, definition.maximum) > 0
    ) {
      throw invalid(`${bandPath}.maximumInclusive`, 'must be within variable bounds');
    }
    if (
      previousMaximum !== undefined &&
      compareFixedPoint(previousMaximum, band.maximumInclusive) >= 0
    ) {
      throw invalid(`${bandPath}.maximumInclusive`, 'band maxima must increase strictly');
    }
    previousMaximum = band.maximumInclusive;
  }

  if (
    previousMaximum === undefined ||
    compareFixedPoint(previousMaximum, definition.maximum) !== 0
  ) {
    throw invalid(`${path}.bands`, 'the final band maximum must equal the variable maximum');
  }
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function invalid(path: string, message: string): SimulationInvariantError {
  return new SimulationInvariantError('STATE_INVALID', path, message);
}

function missing(path: string, referencedId: string): SimulationInvariantError {
  return new SimulationInvariantError(
    'REFERENCE_MISSING',
    path,
    `missing referenced ID ${referencedId}`,
  );
}
