import { canonicalSerialize } from './canonical.js';
import { SimulationInvariantError } from './errors.js';
import {
  assertCanonicalStringOrder,
  assertDomainId,
  assertSha256Hash,
  assertSimulationSeed,
  assertStableToken,
  assertUniqueStrings,
  canonicalStringCompare,
} from './ids.js';
import { assertFixedPoint, assertSafeInteger, compareFixedPoint } from './numbers.js';
import {
  ENGINE_CONTRACT_VERSION,
  HEX_WORLD_HEIGHT,
  HEX_WORLD_WIDTH,
  INTERVENTION_TYPE_IDS,
  type AcceptedIntervention,
  type EnvironmentVariableDefinition,
  type FixedPoint,
  type InterventionEffectDefinition,
  type InterventionTypeId,
  type FixedPointUnit,
  type ObservationDefinition,
  type ObservationScalar,
  type SimulationContent,
  type SimulationInterventionDefinition,
  type SimulationState,
} from './types.js';

const TERRAIN_VALUES = new Set(['SHALLOW_WATER', 'MUD', 'RICE', 'BANK', 'DITCH', 'VEGETATION']);
const POPULATION_STAGES = ['REPRODUCTION', 'MORTALITY'] as const;
const POPULATION_STAGE_SET = new Set(POPULATION_STAGES);
const SEAT_IDS = new Set(['SEAT_A', 'SEAT_B']);
const OBSERVER_ROLES = new Set(['ENVIRONMENTAL', 'BIOLOGICAL']);
const OBSERVATION_OPERATORS = new Set(['LT', 'LTE', 'EQ', 'GTE', 'GT']);
const ENVIRONMENT_OBSERVATION_SCOPES = new Set(['WORLD_AVERAGE', 'EACH_CELL']);
const INTERVENTION_TYPES = new Set<InterventionTypeId>(INTERVENTION_TYPE_IDS);
const CANONICAL_INTERVENTION_TYPE_IDS = [...INTERVENTION_TYPE_IDS].sort(canonicalStringCompare);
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

  const interventionTypeIds = content.interventions.map(
    ({ interventionTypeId }) => interventionTypeId,
  );
  if (!sameStrings(interventionTypeIds, CANONICAL_INTERVENTION_TYPE_IDS)) {
    throw invalid(
      'content.interventions',
      'must contain every Vertical Slice intervention exactly once in canonical ID order',
    );
  }
  for (const [index, definition] of content.interventions.entries()) {
    assertInterventionDefinition(definition, content, `content.interventions[${index}]`);
  }

  const observationIds = content.observations.map(({ observationId }) => observationId);
  assertUniqueStrings(observationIds, 'content.observations');
  assertCanonicalStringOrder(observationIds, 'content.observations');
  for (const [index, definition] of content.observations.entries()) {
    assertObservationDefinition(definition, content, `content.observations[${index}]`);
  }
}

function assertObservationDefinition(
  definition: ObservationDefinition,
  content: SimulationContent,
  path: string,
): void {
  assertThreePartDomainId(definition.observationId, `${path}.observationId`, 'observation');
  if (!OBSERVER_ROLES.has(definition.role)) {
    throw invalid(`${path}.role`, 'must be ENVIRONMENTAL or BIOLOGICAL');
  }
  assertThreePartDomainId(definition.signalId, `${path}.signalId`, 'signal');
  assertSafeInteger(definition.cooldownDays, `${path}.cooldownDays`, { minimum: 0 });
  if (definition.trigger.kind === 'ALWAYS') {
    return;
  }
  if (!OBSERVATION_OPERATORS.has(definition.trigger.operator)) {
    throw invalid(`${path}.trigger.operator`, 'must be a supported comparison operator');
  }
  const leftUnit = assertObservationScalar(
    definition.trigger.left,
    content,
    `${path}.trigger.left`,
  );
  const rightUnit = assertObservationScalar(
    definition.trigger.right,
    content,
    `${path}.trigger.right`,
  );
  if (leftUnit !== rightUnit) {
    throw invalid(`${path}.trigger`, 'comparison operands must have matching fixed-point units');
  }
}

function assertObservationScalar(
  scalar: ObservationScalar,
  content: SimulationContent,
  path: string,
): FixedPointUnit {
  switch (scalar.kind) {
    case 'CONSTANT':
      assertFixedPoint(scalar.quantity, `${path}.quantity`);
      return scalar.quantity.unit;
    case 'ENVIRONMENT': {
      assertDomainId(scalar.variableId, `${path}.variableId`, 'environment');
      if (!ENVIRONMENT_OBSERVATION_SCOPES.has(scalar.scope)) {
        throw invalid(`${path}.scope`, 'must be WORLD_AVERAGE or EACH_CELL');
      }
      const variable = content.environmentVariables.find(
        ({ variableId }) => variableId === scalar.variableId,
      );
      if (variable === undefined) {
        throw missing(`${path}.variableId`, scalar.variableId);
      }
      return variable.unit;
    }
    case 'POPULATION':
      assertDomainId(scalar.contentId, `${path}.contentId`, 'organism');
      return 'population_milli';
    case 'DAY':
      return 'day';
  }
}

function assertInterventionDefinition(
  definition: SimulationInterventionDefinition,
  content: SimulationContent,
  path: string,
): void {
  const expectedTarget = expectedInterventionTarget(definition.interventionTypeId);
  if (definition.target !== expectedTarget) {
    throw invalid(`${path}.target`, `must equal ${expectedTarget}`);
  }

  const parameterIds = definition.parameters.map(({ parameterId }) => parameterId);
  assertUniqueStrings(parameterIds, `${path}.parameters`);
  assertCanonicalStringOrder(parameterIds, `${path}.parameters`);
  for (const [index, parameter] of definition.parameters.entries()) {
    const parameterPath = `${path}.parameters[${index}]`;
    assertDomainId(parameter.parameterId, `${parameterPath}.parameterId`, 'parameter');
    assertSafeInteger(parameter.minimum, `${parameterPath}.minimum`);
    assertSafeInteger(parameter.maximum, `${parameterPath}.maximum`);
    assertSafeInteger(parameter.step, `${parameterPath}.step`, { minimum: 1 });
    if (parameter.minimum > parameter.maximum) {
      throw invalid(parameterPath, 'parameter minimum must not exceed maximum');
    }
  }

  const effectFingerprints = definition.effects.map(canonicalSerialize);
  assertUniqueStrings(effectFingerprints, `${path}.effects`);
  assertCanonicalStringOrder(effectFingerprints, `${path}.effects`);
  for (const [index, effect] of definition.effects.entries()) {
    assertInterventionEffect(effect, definition.target, content, `${path}.effects[${index}]`);
  }
  assertSealedInterventionSemantics(definition, path);
}

function assertInterventionEffect(
  effect: InterventionEffectDefinition,
  target: SimulationInterventionDefinition['target'],
  content: SimulationContent,
  path: string,
): void {
  switch (effect.kind) {
    case 'CHANGE_ENVIRONMENT': {
      assertDomainId(effect.variableId, `${path}.variableId`, 'environment');
      const variable = content.environmentVariables.find(
        ({ variableId }) => variableId === effect.variableId,
      );
      if (variable === undefined) {
        throw missing(`${path}.variableId`, effect.variableId);
      }
      assertFixedPoint(effect.delta, `${path}.delta`, variable.unit);
      if (effect.target === 'SELECTED_HEX' && target !== 'CELL') {
        throw invalid(path, 'SELECTED_HEX effects require a CELL intervention target');
      }
      return;
    }
    case 'CHANGE_POPULATION':
      assertDomainId(effect.contentId, `${path}.contentId`, 'organism');
      assertFixedPoint(effect.delta, `${path}.delta`, 'population_milli');
      if (effect.target === 'SELECTED_GROUP' && target !== 'ORGANISM_GROUP') {
        throw invalid(path, 'SELECTED_GROUP effects require an ORGANISM_GROUP target');
      }
      return;
    case 'RELOCATE_GROUP':
      if (target !== 'ORGANISM_GROUP') {
        throw invalid(path, 'RELOCATE_GROUP requires an ORGANISM_GROUP target');
      }
      return;
    case 'PLACE_REFUGE':
      if (target !== 'CELL') {
        throw invalid(path, 'PLACE_REFUGE requires a CELL target');
      }
      assertContentIdList(effect.beneficiaryContentIds, `${path}.beneficiaryContentIds`);
      assertFixedPoint(effect.suitabilityBonus, `${path}.suitabilityBonus`, 'ratio');
      assertSuitabilityValue(effect.suitabilityBonus.value, `${path}.suitabilityBonus.value`);
      assertDurationDays(
        effect.durationDays,
        `${path}.durationDays`,
        content.observationPeriodDays,
      );
      return;
    case 'PLACE_EXCLOSURE':
      if (target !== 'CELL') {
        throw invalid(path, 'PLACE_EXCLOSURE requires a CELL target');
      }
      assertContentIdList(effect.excludedContentIds, `${path}.excludedContentIds`);
      assertDurationDays(
        effect.durationDays,
        `${path}.durationDays`,
        content.observationPeriodDays,
      );
      return;
  }
}

function assertSealedInterventionSemantics(
  definition: SimulationInterventionDefinition,
  path: string,
): void {
  const structuralKind = expectedStructuralEffect(definition.interventionTypeId);
  const structuralEffects = definition.effects.filter(
    ({ kind }) =>
      kind === 'RELOCATE_GROUP' || kind === 'PLACE_REFUGE' || kind === 'PLACE_EXCLOSURE',
  );

  if (structuralKind === undefined) {
    if (structuralEffects.length !== 0) {
      throw invalid(
        `${path}.effects`,
        'this intervention cannot carry biological structure effects',
      );
    }
    if (
      definition.interventionTypeId === 'intervention.environment.no-intervention' ||
      definition.interventionTypeId === 'intervention.biological.no-intervention'
    ) {
      if (definition.effects.length !== 0 || definition.parameters.length !== 0) {
        throw invalid(`${path}.effects`, 'no-intervention must have no parameters or effects');
      }
      return;
    }
    if (definition.effects.length === 0) {
      throw invalid(`${path}.effects`, 'an active intervention must carry at least one effect');
    }
    return;
  }

  if (structuralEffects.length !== 1 || structuralEffects[0]?.kind !== structuralKind) {
    throw invalid(
      `${path}.effects`,
      `must contain exactly one ${structuralKind} structural effect`,
    );
  }
}

function expectedInterventionTarget(
  interventionTypeId: InterventionTypeId,
): SimulationInterventionDefinition['target'] {
  switch (interventionTypeId) {
    case 'intervention.environment.irrigate-patch':
    case 'intervention.environment.drain-patch':
    case 'intervention.environment.shade-patch':
    case 'intervention.biological.place-refuge':
    case 'intervention.biological.temporary-exclosure':
      return 'CELL';
    case 'intervention.biological.relocate-cluster':
      return 'ORGANISM_GROUP';
    case 'intervention.environment.no-intervention':
    case 'intervention.biological.no-intervention':
      return 'WORLD';
  }
}

function expectedStructuralEffect(
  interventionTypeId: InterventionTypeId,
): 'RELOCATE_GROUP' | 'PLACE_REFUGE' | 'PLACE_EXCLOSURE' | undefined {
  switch (interventionTypeId) {
    case 'intervention.biological.relocate-cluster':
      return 'RELOCATE_GROUP';
    case 'intervention.biological.place-refuge':
      return 'PLACE_REFUGE';
    case 'intervention.biological.temporary-exclosure':
      return 'PLACE_EXCLOSURE';
    case 'intervention.environment.irrigate-patch':
    case 'intervention.environment.drain-patch':
    case 'intervention.environment.shade-patch':
    case 'intervention.environment.no-intervention':
    case 'intervention.biological.no-intervention':
      return undefined;
  }
}

function assertContentIdList(
  values: readonly string[],
  path: string,
  knownContentIds?: ReadonlySet<string>,
): void {
  if (values.length === 0) {
    throw invalid(path, 'must contain at least one content ID');
  }
  assertUniqueStrings(values, path);
  assertCanonicalStringOrder(values, path);
  for (const [index, value] of values.entries()) {
    assertDomainId(value, `${path}[${index}]`, 'organism');
    if (knownContentIds !== undefined && !knownContentIds.has(value)) {
      throw missing(`${path}[${index}]`, value);
    }
  }
}

function assertSuitabilityValue(value: number, path: string): void {
  assertSafeInteger(value, path, { minimum: 1, maximum: 1_000 });
}

function assertDurationDays(value: number, path: string, maximum: number): void {
  assertSafeInteger(value, path, { minimum: 1, maximum });
}

function assertKnownDomainId(
  value: string,
  path: string,
  prefix: string,
  knownValues: ReadonlySet<string>,
): void {
  assertDomainId(value, path, prefix);
  if (!knownValues.has(value)) {
    throw missing(path, value);
  }
}

function assertThreePartDomainId(value: string, path: string, prefix: string): void {
  assertDomainId(value, path, prefix);
  if (value.split('.').length !== 3) {
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      `must have canonical shape ${prefix}.*.*`,
    );
  }
}

function assertKnownReferences(
  values: readonly string[],
  path: string,
  knownValues: ReadonlySet<string>,
): void {
  for (const value of values) {
    if (!knownValues.has(value)) {
      throw missing(path, value);
    }
  }
}

function assertInterventionTypeId(value: InterventionTypeId, path: string): void {
  if (!INTERVENTION_TYPES.has(value)) {
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      'must be a current Vertical Slice intervention ID',
    );
  }
}

export function assertSimulationState(state: Readonly<SimulationState>): void {
  assertSimulationContent(state.content);
  assertLiveSimulationState(state);
}

/** Rechecks mutable live-state boundaries after content has already been validated. */
export function assertLiveSimulationState(state: Readonly<SimulationState>): void {
  if (state.engineContractVersion !== ENGINE_CONTRACT_VERSION) {
    throw invalid('state.engineContractVersion', `must equal ${ENGINE_CONTRACT_VERSION}`);
  }
  assertSimulationSeed(state.seed, 'state.seed');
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
  for (const [definitionIndex, definition] of state.content.interventions.entries()) {
    for (const [effectIndex, effect] of definition.effects.entries()) {
      const path = `state.content.interventions[${definitionIndex}].effects[${effectIndex}]`;
      const referencedContentIds =
        effect.kind === 'CHANGE_POPULATION'
          ? [effect.contentId]
          : effect.kind === 'PLACE_REFUGE'
            ? effect.beneficiaryContentIds
            : effect.kind === 'PLACE_EXCLOSURE'
              ? effect.excludedContentIds
              : [];
      assertKnownReferences(referencedContentIds, path, populationContentIds);
    }
  }
  for (const [index, definition] of state.content.observations.entries()) {
    for (const scalar of observationScalars(definition)) {
      if (scalar.kind === 'POPULATION' && !populationContentIds.has(scalar.contentId)) {
        throw missing(`state.content.observations[${index}].trigger`, scalar.contentId);
      }
    }
  }

  assertActiveRefuges(state, cellIdSet, populationContentIds);
  assertActiveExclosures(state, cellIdSet, populationContentIds);
  const activeEffectIds = [
    ...state.activeRefuges.map(({ interventionId }) => interventionId),
    ...state.activeExclosures.map(({ interventionId }) => interventionId),
  ];
  assertUniqueStrings(activeEffectIds, 'state.activeInterventionEffects');
  assertHabitatSuitability(state, cellIdSet);
  assertObservationHistory(state);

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

function observationScalars(definition: ObservationDefinition): readonly ObservationScalar[] {
  return definition.trigger.kind === 'ALWAYS'
    ? []
    : [definition.trigger.left, definition.trigger.right];
}

function assertObservationHistory(state: Readonly<SimulationState>): void {
  const observationIds = state.observationHistory.map(({ observationId }) => observationId);
  assertUniqueStrings(observationIds, 'state.observationHistory');
  assertCanonicalStringOrder(observationIds, 'state.observationHistory');
  const definitionIds = new Set(
    state.content.observations.map(({ observationId }) => observationId),
  );
  for (const [index, entry] of state.observationHistory.entries()) {
    const path = `state.observationHistory[${index}]`;
    assertKnownDomainId(entry.observationId, `${path}.observationId`, 'observation', definitionIds);
    assertSafeInteger(entry.lastEmittedDay, `${path}.lastEmittedDay`, {
      minimum: 1,
      maximum: state.day - 1,
    });
  }
}

function assertActiveRefuges(
  state: Readonly<SimulationState>,
  cellIds: ReadonlySet<string>,
  populationContentIds: ReadonlySet<string>,
): void {
  const interventionIds = state.activeRefuges.map(({ interventionId }) => interventionId);
  assertUniqueStrings(interventionIds, 'state.activeRefuges');
  assertCanonicalStringOrder(interventionIds, 'state.activeRefuges');
  for (const [index, refuge] of state.activeRefuges.entries()) {
    const path = `state.activeRefuges[${index}]`;
    assertActiveEffectBase(refuge, path, state, cellIds);
    assertContentIdList(
      refuge.beneficiaryContentIds,
      `${path}.beneficiaryContentIds`,
      populationContentIds,
    );
    assertFixedPoint(refuge.suitabilityBonus, `${path}.suitabilityBonus`, 'ratio');
    assertSuitabilityValue(refuge.suitabilityBonus.value, `${path}.suitabilityBonus.value`);
  }
}

function assertActiveExclosures(
  state: Readonly<SimulationState>,
  cellIds: ReadonlySet<string>,
  populationContentIds: ReadonlySet<string>,
): void {
  const interventionIds = state.activeExclosures.map(({ interventionId }) => interventionId);
  assertUniqueStrings(interventionIds, 'state.activeExclosures');
  assertCanonicalStringOrder(interventionIds, 'state.activeExclosures');
  for (const [index, exclosure] of state.activeExclosures.entries()) {
    const path = `state.activeExclosures[${index}]`;
    assertActiveEffectBase(exclosure, path, state, cellIds);
    assertContentIdList(
      exclosure.excludedContentIds,
      `${path}.excludedContentIds`,
      populationContentIds,
    );
  }
}

function assertHabitatSuitability(
  state: Readonly<SimulationState>,
  cellIds: ReadonlySet<string>,
): void {
  const groupIds = new Set(state.populations.map(({ groupId }) => groupId));
  const orderingKeys = state.habitatSuitability.map(
    ({ groupId, cellId }) => `${groupId}\u0000${cellId}`,
  );
  assertUniqueStrings(orderingKeys, 'state.habitatSuitability');
  assertCanonicalStringOrder(orderingKeys, 'state.habitatSuitability');
  for (const [index, suitability] of state.habitatSuitability.entries()) {
    const path = `state.habitatSuitability[${index}]`;
    if (!groupIds.has(suitability.groupId)) {
      throw missing(`${path}.groupId`, suitability.groupId);
    }
    if (!cellIds.has(suitability.cellId)) {
      throw missing(`${path}.cellId`, suitability.cellId);
    }
    assertFixedPoint(suitability.score, `${path}.score`, 'ratio');
    assertSuitabilityValue(suitability.score.value, `${path}.score.value`);
  }
}

function assertActiveEffectBase(
  effect: Readonly<{
    interventionId: string;
    cellId: string;
    activeThroughDay: number;
  }>,
  path: string,
  state: Readonly<SimulationState>,
  cellIds: ReadonlySet<string>,
): void {
  assertDomainId(effect.interventionId, `${path}.interventionId`, 'intervention');
  assertKnownDomainId(effect.cellId, `${path}.cellId`, 'cell', cellIds);
  assertSafeInteger(effect.activeThroughDay, `${path}.activeThroughDay`, {
    minimum: state.day,
    maximum: state.content.observationPeriodDays - 1,
  });
}

export function assertAcceptedInterventions(
  state: Readonly<SimulationState>,
  interventions: readonly AcceptedIntervention[],
): void {
  const orderingKeys = interventions.map(
    ({ seatId, interventionId }) => `${seatId}\u0000${interventionId}`,
  );
  assertUniqueStrings(
    interventions.map(({ interventionId }) => interventionId),
    'acceptedInterventions',
  );
  assertCanonicalStringOrder(orderingKeys, 'acceptedInterventions');
  const definitions = new Map(
    state.content.interventions.map((definition) => [definition.interventionTypeId, definition]),
  );
  const cellIds = new Set(state.world.cells.map(({ cellId }) => cellId));
  const groupIds = new Set(state.populations.map(({ groupId }) => groupId));
  const activeIds = new Set([
    ...state.activeRefuges.map(({ interventionId }) => interventionId),
    ...state.activeExclosures.map(({ interventionId }) => interventionId),
  ]);

  for (const [index, intervention] of interventions.entries()) {
    const path = `acceptedInterventions[${index}]`;
    if (!SEAT_IDS.has(intervention.seatId)) {
      throw invalid(`${path}.seatId`, 'must be SEAT_A or SEAT_B');
    }
    assertDomainId(intervention.interventionId, `${path}.interventionId`, 'intervention');
    if (activeIds.has(intervention.interventionId)) {
      throw new SimulationInvariantError(
        'DUPLICATE_ID',
        `${path}.interventionId`,
        'must not reuse an active intervention effect ID',
      );
    }
    assertInterventionTypeId(intervention.interventionTypeId, `${path}.interventionTypeId`);
    const definition = definitions.get(intervention.interventionTypeId);
    if (definition === undefined) {
      throw missing(`${path}.interventionTypeId`, intervention.interventionTypeId);
    }
    const parameterIds = intervention.parameters.map(({ parameterId }) => parameterId);
    assertUniqueStrings(parameterIds, `${path}.parameters`);
    assertCanonicalStringOrder(parameterIds, `${path}.parameters`);
    const expectedParameterIds = definition.parameters.map(({ parameterId }) => parameterId);
    if (!sameStrings(parameterIds, expectedParameterIds)) {
      throw invalid(`${path}.parameters`, 'must exactly match the compiled parameter definitions');
    }
    for (const [parameterIndex, parameter] of intervention.parameters.entries()) {
      const parameterPath = `${path}.parameters[${parameterIndex}]`;
      assertDomainId(parameter.parameterId, `${parameterPath}.parameterId`, 'parameter');
      assertSafeInteger(parameter.value, `${parameterPath}.value`);
      const parameterDefinition = definition.parameters[parameterIndex];
      if (parameterDefinition === undefined) {
        throw invalid(parameterPath, 'has no compiled parameter definition');
      }
      if (
        parameter.value < parameterDefinition.minimum ||
        parameter.value > parameterDefinition.maximum ||
        (BigInt(parameter.value) - BigInt(parameterDefinition.minimum)) %
          BigInt(parameterDefinition.step) !==
          0n
      ) {
        throw invalid(
          `${parameterPath}.value`,
          'must be within the compiled range and aligned to its step',
        );
      }
    }

    switch (intervention.interventionTypeId) {
      case 'intervention.environment.irrigate-patch':
      case 'intervention.environment.drain-patch':
      case 'intervention.environment.shade-patch':
      case 'intervention.biological.place-refuge':
      case 'intervention.biological.temporary-exclosure':
        assertKnownDomainId(intervention.targetCellId, `${path}.targetCellId`, 'cell', cellIds);
        break;
      case 'intervention.biological.relocate-cluster':
        assertKnownDomainId(intervention.targetGroupId, `${path}.targetGroupId`, 'group', groupIds);
        assertKnownDomainId(
          intervention.destinationCellId,
          `${path}.destinationCellId`,
          'cell',
          cellIds,
        );
        break;
      case 'intervention.environment.no-intervention':
      case 'intervention.biological.no-intervention':
        break;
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
