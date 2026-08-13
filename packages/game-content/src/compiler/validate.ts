import { INTERVENTION_TYPE_IDS, type InterventionTypeId } from '@terrarium/simulation-core';
import {
  projectScienceSubjectForPlayer,
  type EvidenceClaim,
  type ScienceDataDocuments,
  type ScienceSubject,
} from '@terrarium/science-data';

import type {
  AuthoredFixedPoint,
  EnvironmentVariableDefinition,
  ModelEffect,
  ModelUnit,
  ScalarExpression,
  TriggerExpression,
} from '../schemas/index.js';
import { compileQuantity } from './fixed-point.js';
import { sortContentDiagnostics, type ContentDiagnostic } from './diagnostics.js';
import type { LocatedDefinition, ParsedGameContent } from './types.js';

interface ValidationIndex {
  readonly scienceData: ScienceDataDocuments;
  readonly entities: ReadonlyMap<string, ParsedGameContent['entities'][number]>;
  readonly interactions: ReadonlyMap<string, ParsedGameContent['interactions'][number]>;
  readonly studies: ReadonlyMap<string, ParsedGameContent['studies'][number]>;
  readonly observations: ReadonlyMap<string, ParsedGameContent['observations'][number]>;
  readonly evidenceRules: ReadonlyMap<string, ParsedGameContent['evidenceRules'][number]>;
  readonly abstractions: ReadonlyMap<string, ParsedGameContent['abstractions'][number]>;
  readonly subjects: ReadonlyMap<string, ScienceSubject>;
  readonly claims: ReadonlyMap<string, EvidenceClaim>;
  readonly environmentVariables: ReadonlyMap<
    string,
    LocatedDefinition<EnvironmentVariableDefinition>
  >;
}

function addDiagnostic(diagnostics: ContentDiagnostic[], diagnostic: ContentDiagnostic): void {
  diagnostics.push(diagnostic);
}

function indexUnique<T extends LocatedDefinition<unknown>>(
  entries: readonly T[],
  idOf: (entry: T) => string,
  jsonPath: string,
  label: string,
  diagnostics: ContentDiagnostic[],
): Map<string, T> {
  const index = new Map<string, T>();
  for (const entry of entries) {
    const id = idOf(entry);
    if (index.has(id)) {
      addDiagnostic(diagnostics, {
        code: 'DUPLICATE_ID',
        file: entry.file,
        jsonPath,
        referencedId: id,
        message: `Duplicate ${label} ID ${id}.`,
      });
    } else {
      index.set(id, entry);
    }
  }
  return index;
}

function indexNestedUnique<T>(
  records: readonly T[],
  idOf: (record: T) => string,
  file: string,
  jsonPath: string,
  label: string,
  diagnostics: ContentDiagnostic[],
): Map<string, T> {
  const index = new Map<string, T>();
  records.forEach((record, recordIndex) => {
    const id = idOf(record);
    if (index.has(id)) {
      addDiagnostic(diagnostics, {
        code: 'DUPLICATE_ID',
        file,
        jsonPath: `${jsonPath}[${recordIndex}]`,
        referencedId: id,
        message: `Duplicate ${label} ID ${id}.`,
      });
    } else {
      index.set(id, record);
    }
  });
  return index;
}

function buildIndex(data: ParsedGameContent, diagnostics: ContentDiagnostic[]): ValidationIndex {
  const entities = indexUnique(
    data.entities,
    (entry) => entry.value.contentId,
    '$.contentId',
    'entity content',
    diagnostics,
  );
  indexUnique(
    data.entities,
    (entry) => entry.value.rosterSlotId,
    '$.rosterSlotId',
    'roster slot',
    diagnostics,
  );
  const interactions = indexUnique(
    data.interactions,
    (entry) => entry.value.id,
    '$.id',
    'interaction',
    diagnostics,
  );
  const studies = indexUnique(
    data.studies,
    (entry) => entry.value.id,
    '$.id',
    'Study',
    diagnostics,
  );
  const observations = indexUnique(
    data.observations,
    (entry) => entry.value.id,
    '$.id',
    'observation template',
    diagnostics,
  );
  const evidenceRules = indexUnique(
    data.evidenceRules,
    (entry) => entry.value.id,
    '$.id',
    'evidence rule',
    diagnostics,
  );
  const abstractions = indexUnique(
    data.abstractions,
    (entry) => entry.value.id,
    '$.id',
    'abstraction',
    diagnostics,
  );

  const subjects = new Map<string, ScienceSubject>();
  for (const subject of [
    ...data.scienceData.taxonomy.taxa,
    ...data.scienceData.taxonomy.functionalGroups,
  ]) {
    subjects.set(subject.id, subject);
  }
  const claims = new Map(data.scienceData.claims.claims.map((claim) => [claim.id, claim]));

  const environmentEntries: LocatedDefinition<EnvironmentVariableDefinition>[] = [];
  for (const study of data.studies) {
    for (const variable of study.value.initialEnvironment.variables) {
      environmentEntries.push({ file: study.file, value: variable });
    }
  }
  const environmentVariables = indexUnique(
    environmentEntries,
    (entry) => entry.value.variableId,
    '$.initialEnvironment.variables',
    'environment variable',
    diagnostics,
  );

  return {
    scienceData: data.scienceData,
    entities,
    interactions,
    studies,
    observations,
    evidenceRules,
    abstractions,
    subjects,
    claims,
    environmentVariables,
  };
}

function requireReference(
  index: ReadonlyMap<string, unknown>,
  referencedId: string,
  file: string,
  jsonPath: string,
  label: string,
  diagnostics: ContentDiagnostic[],
): boolean {
  if (index.has(referencedId)) return true;
  addDiagnostic(diagnostics, {
    code: 'REFERENCE_MISSING',
    file,
    jsonPath,
    referencedId,
    message: `${label} references missing ID ${referencedId}.`,
  });
  return false;
}

function validatePublicClaim(
  claimId: string,
  file: string,
  jsonPath: string,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
  requiredSubjectId?: string,
): void {
  const claim = index.claims.get(claimId);
  if (claim === undefined) {
    requireReference(index.claims, claimId, file, jsonPath, 'Player fact', diagnostics);
    return;
  }

  if (claim.confidence === 'LOW') {
    addDiagnostic(diagnostics, {
      code: 'LOW_CONFIDENCE_PUBLIC_CLAIM',
      file,
      jsonPath,
      referencedId: claimId,
      message: `Player content cannot expose LOW-confidence claim ${claimId}.`,
    });
    return;
  }

  const subject = index.subjects.get(claim.subjectId);
  if (
    !claim.playerFactEligible ||
    claim.evidenceLevel !== 'SCIENTIFIC_FACT' ||
    subject === undefined ||
    !subject.scienceGate.approvedClaimIds.includes(claim.id) ||
    !['PUBLIC_SPECIES', 'PUBLIC_FUNCTIONAL_GROUP'].includes(subject.scienceGate.playerVisibility) ||
    subject.scienceGate.gateStatus === 'REJECTED'
  ) {
    addDiagnostic(diagnostics, {
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file,
      jsonPath,
      referencedId: claimId,
      message: `Claim ${claimId} is not approved for player content.`,
    });
  }

  if (requiredSubjectId !== undefined && claim.subjectId !== requiredSubjectId) {
    addDiagnostic(diagnostics, {
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file,
      jsonPath,
      referencedId: claimId,
      message: `HOLD proxy facts must belong to functional-group subject ${requiredSubjectId}.`,
    });
  }
}

function validateEntity(
  entry: ParsedGameContent['entities'][number],
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  const entity = entry.value;
  const subject = index.subjects.get(entity.scienceSubjectId);
  if (subject === undefined) {
    requireReference(
      index.subjects,
      entity.scienceSubjectId,
      entry.file,
      '$.scienceSubjectId',
      `Entity ${entity.contentId}`,
      diagnostics,
    );
  } else {
    if (entity.entityKind !== subject.rank) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_KIND_MISMATCH',
        file: entry.file,
        jsonPath: '$.entityKind',
        referencedId: entity.scienceSubjectId,
        message: `Entity kind ${entity.entityKind} does not match science rank ${subject.rank}.`,
      });
    }

    const gate = subject.scienceGate;
    const heldProxy =
      gate.gateStatus === 'HOLD' && gate.playerVisibility === 'PUBLIC_FUNCTIONAL_GROUP';

    const playerProjection = projectScienceSubjectForPlayer(index.scienceData, subject.id, {
      allowedHoldFunctionalGroupIds:
        heldProxy && entity.proxyUsage !== undefined ? [subject.id] : [],
    });
    if (!playerProjection.eligible) {
      for (const diagnostic of playerProjection.diagnostics) {
        addDiagnostic(diagnostics, {
          code: diagnostic.code,
          file: entry.file,
          jsonPath: '$.scienceSubjectId',
          referencedId: entity.scienceSubjectId,
          message: diagnostic.message,
        });
      }
    }

    if (heldProxy) {
      if (entity.proxyUsage === undefined) {
        addDiagnostic(diagnostics, {
          code: 'HOLD_PROXY_POLICY_MISSING',
          file: entry.file,
          jsonPath: '$.proxyUsage',
          referencedId: entity.scienceSubjectId,
          message: 'A HOLD functional-group entity requires a Study allowlist.',
        });
      }
    } else if (entity.proxyUsage !== undefined) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_KIND_MISMATCH',
        file: entry.file,
        jsonPath: '$.proxyUsage',
        referencedId: entity.scienceSubjectId,
        message: 'proxyUsage is only valid for a HOLD functional-group entity.',
      });
    }
  }

  entity.science.claimIds.forEach((claimId, claimIndex) => {
    requireReference(
      index.claims,
      claimId,
      entry.file,
      `$.science.claimIds[${claimIndex}]`,
      `Entity ${entity.contentId}`,
      diagnostics,
    );
  });

  const isHeldProxy = subject?.scienceGate.gateStatus === 'HOLD';
  entity.science.playerFacts.forEach((fact, factIndex) => {
    fact.claimIds.forEach((claimId, claimIndex) => {
      validatePublicClaim(
        claimId,
        entry.file,
        `$.science.playerFacts[${factIndex}].claimIds[${claimIndex}]`,
        index,
        diagnostics,
        isHeldProxy ? entity.scienceSubjectId : undefined,
      );
    });
  });

  for (const [parameterName, parameter] of Object.entries(entity.gameplay.parameters)) {
    compileQuantity(
      parameter.quantity,
      entry.file,
      `$.gameplay.parameters[${JSON.stringify(parameterName)}].quantity`,
      diagnostics,
    );
  }

  entity.proxyUsage?.allowedStudyIds.forEach((studyId, studyIndex) => {
    requireReference(
      index.studies,
      studyId,
      entry.file,
      `$.proxyUsage.allowedStudyIds[${studyIndex}]`,
      `Proxy ${entity.contentId}`,
      diagnostics,
    );
    if (
      entity.contentId === 'organism.jp-paddy.chironomid-proxy' &&
      studyId !== 'study.jp-paddy.living-paddy'
    ) {
      addDiagnostic(diagnostics, {
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: entry.file,
        jsonPath: `$.proxyUsage.allowedStudyIds[${studyIndex}]`,
        referencedId: studyId,
        message: 'The Phase 0 chironomid proxy is only allowed in Study 01.',
      });
    }
  });
}

function scalarUnit(
  expression: ScalarExpression,
  file: string,
  jsonPath: string,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): ModelUnit | undefined {
  switch (expression.kind) {
    case 'CONSTANT':
      compileQuantity(expression.quantity, file, `${jsonPath}.quantity`, diagnostics);
      return expression.quantity.unit;
    case 'DAY':
      return 'day';
    case 'POPULATION':
      requireReference(
        index.entities,
        expression.contentId,
        file,
        `${jsonPath}.contentId`,
        'Population expression',
        diagnostics,
      );
      return 'population_milli';
    case 'ENVIRONMENT': {
      const variable = index.environmentVariables.get(expression.variableId);
      if (variable === undefined) {
        requireReference(
          index.environmentVariables,
          expression.variableId,
          file,
          `${jsonPath}.variableId`,
          'Environment expression',
          diagnostics,
        );
      }
      return variable?.value.unit;
    }
  }
}

function validateTrigger(
  trigger: TriggerExpression,
  file: string,
  jsonPath: string,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  switch (trigger.kind) {
    case 'ALWAYS':
      return;
    case 'COMPARE': {
      const left = scalarUnit(trigger.left, file, `${jsonPath}.left`, index, diagnostics);
      const right = scalarUnit(trigger.right, file, `${jsonPath}.right`, index, diagnostics);
      if (left !== undefined && right !== undefined && left !== right) {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file,
          jsonPath,
          message: `Comparison operands use incompatible units ${left} and ${right}.`,
        });
      }
      return;
    }
  }
}

function validateEffect(
  effect: ModelEffect,
  file: string,
  jsonPath: string,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  switch (effect.kind) {
    case 'CHANGE_POPULATION':
      compileQuantity(effect.delta, file, `${jsonPath}.delta`, diagnostics);
      requireReference(
        index.entities,
        effect.contentId,
        file,
        `${jsonPath}.contentId`,
        'Population effect',
        diagnostics,
      );
      if (effect.delta.unit !== 'population_milli') {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file,
          jsonPath: `${jsonPath}.delta.unit`,
          message: 'Population effects must use population_milli.',
        });
      }
      return;
    case 'CHANGE_ENVIRONMENT': {
      const compiled = compileQuantity(effect.delta, file, `${jsonPath}.delta`, diagnostics);
      const variable = index.environmentVariables.get(effect.variableId);
      if (variable === undefined) {
        requireReference(
          index.environmentVariables,
          effect.variableId,
          file,
          `${jsonPath}.variableId`,
          'Environment effect',
          diagnostics,
        );
      } else if (compiled !== undefined && effect.delta.unit !== variable.value.unit) {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file,
          jsonPath: `${jsonPath}.delta.unit`,
          message: `Environment effect must use ${variable.value.unit}.`,
        });
      }
      return;
    }
    case 'PLACE_REFUGE': {
      const compiledBonus = compileQuantity(
        effect.suitabilityBonus,
        file,
        `${jsonPath}.suitabilityBonus`,
        diagnostics,
      );
      if (effect.suitabilityBonus.unit !== 'ratio') {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file,
          jsonPath: `${jsonPath}.suitabilityBonus.unit`,
          message: 'Refuge suitabilityBonus must use ratio.',
        });
      } else if (
        compiledBonus !== undefined &&
        (compiledBonus.value < 1 || compiledBonus.value > 1_000)
      ) {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file,
          jsonPath: `${jsonPath}.suitabilityBonus.value`,
          message: 'Refuge suitabilityBonus must be greater than 0 and at most 1.',
        });
      }
      effect.beneficiaryContentIds.forEach((contentId, contentIndex) =>
        requireReference(
          index.entities,
          contentId,
          file,
          `${jsonPath}.beneficiaryContentIds[${contentIndex}]`,
          'Refuge beneficiary',
          diagnostics,
        ),
      );
      return;
    }
    case 'PLACE_EXCLOSURE':
      effect.excludedContentIds.forEach((contentId, contentIndex) =>
        requireReference(
          index.entities,
          contentId,
          file,
          `${jsonPath}.excludedContentIds[${contentIndex}]`,
          'Exclosure exclusion',
          diagnostics,
        ),
      );
      return;
    case 'RELOCATE_GROUP':
      return;
  }
}

function validateInteraction(
  entry: ParsedGameContent['interactions'][number],
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  const interaction = entry.value;
  requireReference(
    index.entities,
    interaction.actorContentId,
    entry.file,
    '$.actorContentId',
    `Interaction ${interaction.id}`,
    diagnostics,
  );
  requireReference(
    index.entities,
    interaction.targetContentId,
    entry.file,
    '$.targetContentId',
    `Interaction ${interaction.id}`,
    diagnostics,
  );
  const actor = index.entities.get(interaction.actorContentId)?.value;
  const target = index.entities.get(interaction.targetContentId)?.value;
  const relatedSubjectIds = new Set<string>(
    [actor?.scienceSubjectId, target?.scienceSubjectId].filter(
      (subjectId): subjectId is NonNullable<typeof subjectId> => subjectId !== undefined,
    ),
  );
  interaction.evidenceClaimIds.forEach((claimId, claimIndex) => {
    const exists = requireReference(
      index.claims,
      claimId,
      entry.file,
      `$.evidenceClaimIds[${claimIndex}]`,
      `Interaction ${interaction.id}`,
      diagnostics,
    );
    const claim = index.claims.get(claimId);
    if (exists && claim !== undefined && !relatedSubjectIds.has(claim.subjectId)) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_KIND_MISMATCH',
        file: entry.file,
        jsonPath: `$.evidenceClaimIds[${claimIndex}]`,
        referencedId: claimId,
        message: `Interaction claim ${claimId} is not owned by its actor or target subject.`,
      });
    }
  });
  const abstraction = index.abstractions.get(interaction.abstractionId);
  if (abstraction === undefined) {
    addDiagnostic(diagnostics, {
      code: 'ABSTRACTION_MISSING',
      file: entry.file,
      jsonPath: '$.abstractionId',
      referencedId: interaction.abstractionId,
      message: `Interaction ${interaction.id} has no matching gameplay abstraction.`,
    });
  } else {
    interaction.evidenceClaimIds.forEach((claimId, claimIndex) => {
      if (!abstraction.value.evidenceClaimIds.includes(claimId)) {
        addDiagnostic(diagnostics, {
          code: 'REFERENCE_KIND_MISMATCH',
          file: entry.file,
          jsonPath: `$.evidenceClaimIds[${claimIndex}]`,
          referencedId: claimId,
          message: `Abstraction ${interaction.abstractionId} does not trace claim ${claimId}.`,
        });
      }
    });
  }
  validateTrigger(interaction.rule.trigger, entry.file, '$.rule.trigger', index, diagnostics);
  interaction.rule.effect.forEach((effect, effectIndex) => {
    if (
      effect.kind === 'RELOCATE_GROUP' ||
      effect.kind === 'PLACE_REFUGE' ||
      effect.kind === 'PLACE_EXCLOSURE'
    ) {
      addDiagnostic(diagnostics, {
        code: 'SCHEMA_INVALID',
        file: entry.file,
        jsonPath: `$.rule.effect[${effectIndex}]`,
        message: 'Biological structure effects are only valid in Study interventions.',
      });
    }
    validateEffect(effect, entry.file, `$.rule.effect[${effectIndex}]`, index, diagnostics);
  });
}

function compileFixedPointForValidation(
  quantity: AuthoredFixedPoint,
  expectedUnit: ModelUnit,
  file: string,
  jsonPath: string,
  diagnostics: ContentDiagnostic[],
): number | undefined {
  if (quantity.unit !== expectedUnit) {
    addDiagnostic(diagnostics, {
      code: 'UNIT_INVALID',
      file,
      jsonPath: `${jsonPath}.unit`,
      message: `Expected unit ${expectedUnit}, received ${quantity.unit}.`,
    });
  }
  return compileQuantity(quantity, file, jsonPath, diagnostics)?.value;
}

function validateEnvironmentVariable(
  variable: EnvironmentVariableDefinition,
  file: string,
  jsonPath: string,
  diagnostics: ContentDiagnostic[],
): void {
  const minimum = compileFixedPointForValidation(
    variable.minimum,
    variable.unit,
    file,
    `${jsonPath}.minimum`,
    diagnostics,
  );
  const maximum = compileFixedPointForValidation(
    variable.maximum,
    variable.unit,
    file,
    `${jsonPath}.maximum`,
    diagnostics,
  );
  if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
    addDiagnostic(diagnostics, {
      code: 'UNIT_INVALID',
      file,
      jsonPath,
      message: 'Environment variable minimum must not exceed maximum.',
    });
  }

  let previousMaximum: number | undefined;
  const bandNames = new Set<string>();
  variable.bands.forEach((band, bandIndex) => {
    if (bandNames.has(band.band)) {
      addDiagnostic(diagnostics, {
        code: 'DUPLICATE_ID',
        file,
        jsonPath: `${jsonPath}.bands[${bandIndex}].band`,
        referencedId: band.band,
        message: `Duplicate environment band ${band.band}.`,
      });
    }
    bandNames.add(band.band);
    const bandMaximum = compileFixedPointForValidation(
      band.maximumInclusive,
      variable.unit,
      file,
      `${jsonPath}.bands[${bandIndex}].maximumInclusive`,
      diagnostics,
    );
    if (
      bandMaximum !== undefined &&
      ((minimum !== undefined && bandMaximum < minimum) ||
        (maximum !== undefined && bandMaximum > maximum) ||
        (previousMaximum !== undefined && bandMaximum <= previousMaximum))
    ) {
      addDiagnostic(diagnostics, {
        code: 'UNIT_INVALID',
        file,
        jsonPath: `${jsonPath}.bands[${bandIndex}].maximumInclusive`,
        message: 'Band maxima must increase strictly within the variable bounds.',
      });
    }
    previousMaximum = bandMaximum;
  });

  if (maximum !== undefined && previousMaximum !== undefined && maximum !== previousMaximum) {
    addDiagnostic(diagnostics, {
      code: 'UNIT_INVALID',
      file,
      jsonPath: `${jsonPath}.bands`,
      message: 'The final environment band maximum must equal the variable maximum.',
    });
  }
}

function validateStudy(
  entry: ParsedGameContent['studies'][number],
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  const study = entry.value;
  indexNestedUnique(
    study.roster,
    (record) => record.slotId,
    entry.file,
    '$.roster',
    'Study roster slot',
    diagnostics,
  );
  indexNestedUnique(
    study.roster,
    (record) => record.entityContentId,
    entry.file,
    '$.roster',
    'Study roster entity',
    diagnostics,
  );
  study.roster.forEach((record, rosterIndex) => {
    const entity = index.entities.get(record.entityContentId);
    if (
      requireReference(
        index.entities,
        record.entityContentId,
        entry.file,
        `$.roster[${rosterIndex}].entityContentId`,
        `Study ${study.id}`,
        diagnostics,
      ) &&
      entity?.value.rosterSlotId !== record.slotId
    ) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_KIND_MISMATCH',
        file: entry.file,
        jsonPath: `$.roster[${rosterIndex}].slotId`,
        referencedId: record.slotId,
        message: `${record.entityContentId} belongs to slot ${entity?.value.rosterSlotId}.`,
      });
    }
    if (!record.allowed) {
      addDiagnostic(diagnostics, {
        code: 'GATE_NOT_APPROVED',
        file: entry.file,
        jsonPath: `$.roster[${rosterIndex}].allowed`,
        referencedId: record.entityContentId,
        message: 'Disallowed entities cannot enter a runtime Study roster.',
      });
    }
    const initialPopulation = compileFixedPointForValidation(
      record.initialPopulation,
      'population_milli',
      entry.file,
      `$.roster[${rosterIndex}].initialPopulation`,
      diagnostics,
    );
    if (initialPopulation !== undefined && initialPopulation < 0) {
      addDiagnostic(diagnostics, {
        code: 'UNIT_INVALID',
        file: entry.file,
        jsonPath: `$.roster[${rosterIndex}].initialPopulation.value`,
        message: 'Initial population must not be negative.',
      });
    }
    const allowedStudies = entity?.value.proxyUsage?.allowedStudyIds;
    if (allowedStudies !== undefined && !allowedStudies.includes(study.id)) {
      addDiagnostic(diagnostics, {
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: entry.file,
        jsonPath: `$.roster[${rosterIndex}].entityContentId`,
        referencedId: record.entityContentId,
        message: `Proxy ${record.entityContentId} is not allowlisted for ${study.id}.`,
      });
    }
  });

  const variableById = indexNestedUnique(
    study.initialEnvironment.variables,
    (variable) => variable.variableId,
    entry.file,
    '$.initialEnvironment.variables',
    'Study environment variable',
    diagnostics,
  );
  study.initialEnvironment.variables.forEach((variable, variableIndex) =>
    validateEnvironmentVariable(
      variable,
      entry.file,
      `$.initialEnvironment.variables[${variableIndex}]`,
      diagnostics,
    ),
  );

  const cellById = indexNestedUnique(
    study.grid.cells,
    (cell) => cell.cellId,
    entry.file,
    '$.grid.cells',
    'cell',
    diagnostics,
  );
  indexNestedUnique(
    study.grid.cells,
    (cell) => `${cell.coordinate.column},${cell.coordinate.row}`,
    entry.file,
    '$.grid.cells',
    'cell coordinate',
    diagnostics,
  );
  study.grid.cells.forEach((cell, cellIndex) => {
    const environmentIds = new Set<string>();
    cell.environment.forEach((initial, environmentIndex) => {
      if (environmentIds.has(initial.variableId)) {
        addDiagnostic(diagnostics, {
          code: 'DUPLICATE_ID',
          file: entry.file,
          jsonPath: `$.grid.cells[${cellIndex}].environment[${environmentIndex}].variableId`,
          referencedId: initial.variableId,
          message: `Cell ${cell.cellId} repeats environment variable ${initial.variableId}.`,
        });
      }
      environmentIds.add(initial.variableId);
      const variable = variableById.get(initial.variableId);
      if (variable === undefined) {
        requireReference(
          variableById,
          initial.variableId,
          entry.file,
          `$.grid.cells[${cellIndex}].environment[${environmentIndex}].variableId`,
          `Cell ${cell.cellId}`,
          diagnostics,
        );
      } else {
        const value = compileFixedPointForValidation(
          initial.value,
          variable.unit,
          entry.file,
          `$.grid.cells[${cellIndex}].environment[${environmentIndex}].value`,
          diagnostics,
        );
        const minimum = compileQuantity(
          variable.minimum,
          entry.file,
          '$.initialEnvironment.variables.minimum',
          diagnostics,
        )?.value;
        const maximum = compileQuantity(
          variable.maximum,
          entry.file,
          '$.initialEnvironment.variables.maximum',
          diagnostics,
        )?.value;
        if (
          value !== undefined &&
          minimum !== undefined &&
          maximum !== undefined &&
          (value < minimum || value > maximum)
        ) {
          addDiagnostic(diagnostics, {
            code: 'UNIT_INVALID',
            file: entry.file,
            jsonPath: `$.grid.cells[${cellIndex}].environment[${environmentIndex}].value`,
            message: `Initial value for ${initial.variableId} is outside its bounds.`,
          });
        }
      }
    });
    for (const variableId of variableById.keys()) {
      if (!environmentIds.has(variableId)) {
        addDiagnostic(diagnostics, {
          code: 'REFERENCE_MISSING',
          file: entry.file,
          jsonPath: `$.grid.cells[${cellIndex}].environment`,
          referencedId: variableId,
          message: `Cell ${cell.cellId} has no initial value for ${variableId}.`,
        });
      }
    }
  });

  indexNestedUnique(
    study.roster,
    (record) => record.initialGroupId,
    entry.file,
    '$.roster',
    'initial population group',
    diagnostics,
  );
  study.roster.forEach((record, rosterIndex) =>
    requireReference(
      cellById,
      record.initialCellId,
      entry.file,
      `$.roster[${rosterIndex}].initialCellId`,
      `Roster slot ${record.slotId}`,
      diagnostics,
    ),
  );

  const progressionRuleIds = new Set<string>();
  study.simulationRules.environmentProgressions.forEach((rule, ruleIndex) => {
    if (progressionRuleIds.has(rule.ruleId)) {
      addDiagnostic(diagnostics, {
        code: 'DUPLICATE_ID',
        file: entry.file,
        jsonPath: `$.simulationRules.environmentProgressions[${ruleIndex}].ruleId`,
        referencedId: rule.ruleId,
        message: `Duplicate simulation rule ID ${rule.ruleId}.`,
      });
    }
    progressionRuleIds.add(rule.ruleId);
    const variable = variableById.get(rule.variableId);
    requireReference(
      variableById,
      rule.variableId,
      entry.file,
      `$.simulationRules.environmentProgressions[${ruleIndex}].variableId`,
      `Environment progression ${rule.ruleId}`,
      diagnostics,
    );
    rule.targetCellIds.forEach((cellId, targetIndex) =>
      requireReference(
        cellById,
        cellId,
        entry.file,
        `$.simulationRules.environmentProgressions[${ruleIndex}].targetCellIds[${targetIndex}]`,
        `Environment progression ${rule.ruleId}`,
        diagnostics,
      ),
    );
    compileFixedPointForValidation(
      rule.deltaPerDay,
      variable?.unit ?? rule.deltaPerDay.unit,
      entry.file,
      `$.simulationRules.environmentProgressions[${ruleIndex}].deltaPerDay`,
      diagnostics,
    );
  });
  study.simulationRules.populationProgressions.forEach((rule, ruleIndex) => {
    if (progressionRuleIds.has(rule.ruleId)) {
      addDiagnostic(diagnostics, {
        code: 'DUPLICATE_ID',
        file: entry.file,
        jsonPath: `$.simulationRules.populationProgressions[${ruleIndex}].ruleId`,
        referencedId: rule.ruleId,
        message: `Duplicate simulation rule ID ${rule.ruleId}.`,
      });
    }
    progressionRuleIds.add(rule.ruleId);
    const rosterByEntityId = new Map(
      study.roster.map((rosterEntry) => [rosterEntry.entityContentId, rosterEntry]),
    );
    requireReference(
      rosterByEntityId,
      rule.targetContentId,
      entry.file,
      `$.simulationRules.populationProgressions[${ruleIndex}].targetContentId`,
      `Population progression ${rule.ruleId} Study roster`,
      diagnostics,
    );
    const values = [
      ['magnitudePerDay', rule.magnitudePerDay],
      ['minimumPopulation', rule.minimumPopulation],
      ['maximumPopulation', rule.maximumPopulation],
    ] as const;
    const compiled = values.map(([field, quantity]) =>
      compileFixedPointForValidation(
        quantity,
        'population_milli',
        entry.file,
        `$.simulationRules.populationProgressions[${ruleIndex}].${field}`,
        diagnostics,
      ),
    );
    if (compiled[0] !== undefined && compiled[0] < 0) {
      addDiagnostic(diagnostics, {
        code: 'UNIT_INVALID',
        file: entry.file,
        jsonPath: `$.simulationRules.populationProgressions[${ruleIndex}].magnitudePerDay`,
        message: 'Population progression magnitude must not be negative.',
      });
    }
    if (compiled[1] !== undefined && compiled[2] !== undefined && compiled[1] > compiled[2]) {
      addDiagnostic(diagnostics, {
        code: 'UNIT_INVALID',
        file: entry.file,
        jsonPath: `$.simulationRules.populationProgressions[${ruleIndex}]`,
        message: 'Population minimum must not exceed maximum.',
      });
    }
  });

  const interventionIds = new Set<string>();
  const rosterByEntityId = new Map(
    study.roster.map((rosterEntry) => [rosterEntry.entityContentId, rosterEntry]),
  );
  study.interventions.forEach((intervention, interventionIndex) => {
    if (interventionIds.has(intervention.id)) {
      addDiagnostic(diagnostics, {
        code: 'DUPLICATE_ID',
        file: entry.file,
        jsonPath: `$.interventions[${interventionIndex}].id`,
        referencedId: intervention.id,
        message: `Duplicate intervention ID ${intervention.id}.`,
      });
    }
    interventionIds.add(intervention.id);
    const expectedScope = intervention.role === 'ENVIRONMENTAL' ? 'environment' : 'biological';
    if (!intervention.id.startsWith(`intervention.${expectedScope}.`)) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_KIND_MISMATCH',
        file: entry.file,
        jsonPath: `$.interventions[${interventionIndex}].id`,
        referencedId: intervention.id,
        message: `${intervention.role} intervention IDs must use the intervention.${expectedScope}.* scope.`,
      });
    }
    const isNoIntervention =
      intervention.id === 'intervention.environment.no-intervention' ||
      intervention.id === 'intervention.biological.no-intervention';
    const expectedTarget = expectedInterventionTarget(intervention.id);
    if (intervention.target !== expectedTarget) {
      addDiagnostic(diagnostics, {
        code: 'SCHEMA_INVALID',
        file: entry.file,
        jsonPath: `$.interventions[${interventionIndex}].target`,
        message: `${intervention.id} target must be ${expectedTarget}.`,
      });
    }
    const expectedStructuralKind = expectedStructuralEffect(intervention.id);
    const structuralEffects = intervention.modelEffects.filter(
      ({ kind }) =>
        kind === 'RELOCATE_GROUP' || kind === 'PLACE_REFUGE' || kind === 'PLACE_EXCLOSURE',
    );
    if (expectedStructuralKind === undefined) {
      if (structuralEffects.length > 0) {
        addDiagnostic(diagnostics, {
          code: 'SCHEMA_INVALID',
          file: entry.file,
          jsonPath: `$.interventions[${interventionIndex}].modelEffects`,
          message: `${intervention.id} cannot carry biological structure effects.`,
        });
      }
    } else {
      if (
        intervention.modelEffects.length !== 1 ||
        structuralEffects[0]?.kind !== expectedStructuralKind
      ) {
        addDiagnostic(diagnostics, {
          code: 'SCHEMA_INVALID',
          file: entry.file,
          jsonPath: `$.interventions[${interventionIndex}].modelEffects`,
          message: `${intervention.id} must contain exactly one ${expectedStructuralKind} effect.`,
        });
      }
      if (intervention.parameters.length !== 0) {
        addDiagnostic(diagnostics, {
          code: 'SCHEMA_INVALID',
          file: entry.file,
          jsonPath: `$.interventions[${interventionIndex}].parameters`,
          message: `${intervention.id} does not accept authored numeric parameters.`,
        });
      }
    }
    if (isNoIntervention) {
      const invalidNoInterventionFields = [
        [intervention.target !== 'WORLD', 'target', 'No-intervention target must be WORLD.'],
        [
          intervention.capacityCost !== 0,
          'capacityCost',
          'No-intervention capacityCost must be 0.',
        ],
        [
          intervention.parameters.length !== 0,
          'parameters',
          'No-intervention parameters must be empty.',
        ],
        [
          intervention.validationRule.kind !== 'ALWAYS',
          'validationRule',
          'No-intervention validationRule must be ALWAYS.',
        ],
        [
          intervention.modelEffects.length !== 0,
          'modelEffects',
          'No-intervention modelEffects must be empty.',
        ],
      ] as const;
      for (const [invalid, field, message] of invalidNoInterventionFields) {
        if (invalid) {
          addDiagnostic(diagnostics, {
            code: 'SCHEMA_INVALID',
            file: entry.file,
            jsonPath: `$.interventions[${interventionIndex}].${field}`,
            message,
          });
        }
      }
    } else {
      if (intervention.capacityCost < 1) {
        addDiagnostic(diagnostics, {
          code: 'SCHEMA_INVALID',
          file: entry.file,
          jsonPath: `$.interventions[${interventionIndex}].capacityCost`,
          message: 'Intervention capacityCost must be at least 1.',
        });
      }
      if (intervention.modelEffects.length < 1) {
        addDiagnostic(diagnostics, {
          code: 'SCHEMA_INVALID',
          file: entry.file,
          jsonPath: `$.interventions[${interventionIndex}].modelEffects`,
          message: 'Intervention modelEffects must not be empty.',
        });
      }
    }
    validateTrigger(
      intervention.validationRule,
      entry.file,
      `$.interventions[${interventionIndex}].validationRule`,
      index,
      diagnostics,
    );
    intervention.modelEffects.forEach((effect, effectIndex) => {
      const effectPath = `$.interventions[${interventionIndex}].modelEffects[${effectIndex}]`;
      validateEffect(effect, entry.file, effectPath, index, diagnostics);
      const contentIds =
        effect.kind === 'PLACE_REFUGE'
          ? effect.beneficiaryContentIds
          : effect.kind === 'PLACE_EXCLOSURE'
            ? effect.excludedContentIds
            : effect.kind === 'CHANGE_POPULATION'
              ? [effect.contentId]
              : [];
      contentIds.forEach((contentId, contentIndex) => {
        if (index.entities.has(contentId)) {
          requireReference(
            rosterByEntityId,
            contentId,
            entry.file,
            effect.kind === 'CHANGE_POPULATION'
              ? `${effectPath}.contentId`
              : `${effectPath}.${effect.kind === 'PLACE_REFUGE' ? 'beneficiaryContentIds' : 'excludedContentIds'}[${contentIndex}]`,
            `Intervention ${intervention.id} Study roster`,
            diagnostics,
          );
        }
      });
      if (
        effect.kind === 'CHANGE_ENVIRONMENT' &&
        index.environmentVariables.has(effect.variableId)
      ) {
        requireReference(
          variableById,
          effect.variableId,
          entry.file,
          `${effectPath}.variableId`,
          `Intervention ${intervention.id} Study environment`,
          diagnostics,
        );
      }
      if (
        (effect.kind === 'CHANGE_ENVIRONMENT' &&
          effect.target === 'SELECTED_HEX' &&
          intervention.target !== 'HEX') ||
        (effect.kind === 'CHANGE_POPULATION' &&
          effect.target === 'SELECTED_GROUP' &&
          intervention.target !== 'ORGANISM_GROUP')
      ) {
        addDiagnostic(diagnostics, {
          code: 'SCHEMA_INVALID',
          file: entry.file,
          jsonPath: `${effectPath}.target`,
          message: `${effect.target} is incompatible with intervention target ${intervention.target}.`,
        });
      }
      if (effect.kind === 'PLACE_REFUGE' || effect.kind === 'PLACE_EXCLOSURE') {
        if (effect.durationDays < 1 || effect.durationDays > study.observationPeriodDays - 1) {
          addDiagnostic(diagnostics, {
            code: 'SCHEMA_INVALID',
            file: entry.file,
            jsonPath: `${effectPath}.durationDays`,
            message: `Structural effect durationDays must be between 1 and ${study.observationPeriodDays - 1}.`,
          });
        }
      }
    });
    const parameterIds = new Set<string>();
    intervention.parameters.forEach((parameter, parameterIndex) => {
      if (parameterIds.has(parameter.id)) {
        addDiagnostic(diagnostics, {
          code: 'DUPLICATE_ID',
          file: entry.file,
          jsonPath: `$.interventions[${interventionIndex}].parameters[${parameterIndex}].id`,
          referencedId: parameter.id,
          message: `Duplicate intervention parameter ${parameter.id}.`,
        });
      }
      parameterIds.add(parameter.id);
      const path = `$.interventions[${interventionIndex}].parameters[${parameterIndex}]`;
      if (
        parameter.minimum.unit !== parameter.maximum.unit ||
        parameter.minimum.unit !== parameter.step.unit
      ) {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file: entry.file,
          jsonPath: path,
          message: 'Parameter minimum, maximum and step must use the same unit.',
        });
      }
      const minimum = compileQuantity(
        parameter.minimum,
        entry.file,
        `${path}.minimum`,
        diagnostics,
      );
      const maximum = compileQuantity(
        parameter.maximum,
        entry.file,
        `${path}.maximum`,
        diagnostics,
      );
      const step = compileQuantity(parameter.step, entry.file, `${path}.step`, diagnostics);
      if (
        minimum !== undefined &&
        maximum !== undefined &&
        step !== undefined &&
        (minimum.value > maximum.value || step.value <= 0)
      ) {
        addDiagnostic(diagnostics, {
          code: 'UNIT_INVALID',
          file: entry.file,
          jsonPath: path,
          message: 'Parameter bounds must increase and step must be positive.',
        });
      }
    });
  });
  for (const interventionTypeId of INTERVENTION_TYPE_IDS) {
    if (!interventionIds.has(interventionTypeId)) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_MISSING',
        file: entry.file,
        jsonPath: '$.interventions',
        referencedId: interventionTypeId,
        message: `Study ${study.id} is missing intervention ${interventionTypeId}.`,
      });
    }
  }

  study.constraints.forEach((constraint, constraintIndex) =>
    validateTrigger(
      constraint.rule,
      entry.file,
      `$.constraints[${constraintIndex}].rule`,
      index,
      diagnostics,
    ),
  );
  study.outcomeRules.forEach((outcomeRule, outcomeIndex) =>
    validateTrigger(
      outcomeRule.when,
      entry.file,
      `$.outcomeRules[${outcomeIndex}].when`,
      index,
      diagnostics,
    ),
  );
  study.observationTemplateIds.forEach((observationId, observationIndex) => {
    const observation = index.observations.get(observationId);
    if (
      !requireReference(
        index.observations,
        observationId,
        entry.file,
        `$.observationTemplateIds[${observationIndex}]`,
        `Study ${study.id}`,
        diagnostics,
      ) ||
      observation === undefined
    ) {
      return;
    }
    validateStudyObservation(
      observation,
      study.id,
      index,
      variableById,
      rosterByEntityId,
      diagnostics,
    );
  });
  validateStudyEvidenceRules(entry, index, diagnostics);
}

function validateStudyObservation(
  observationEntry: ParsedGameContent['observations'][number],
  studyId: string,
  index: ValidationIndex,
  environmentVariables: ReadonlyMap<string, unknown>,
  rosterEntities: ReadonlyMap<string, unknown>,
  diagnostics: ContentDiagnostic[],
): void {
  const observation = observationEntry.value;
  if (observation.trigger.kind === 'ALWAYS') return;
  for (const [side, scalar] of [
    ['left', observation.trigger.left],
    ['right', observation.trigger.right],
  ] as const) {
    const jsonPath = `$.trigger.${side}`;
    switch (scalar.kind) {
      case 'CONSTANT':
        if (scalar.quantity.unit === 'probability') {
          addDiagnostic(diagnostics, {
            code: 'UNIT_INVALID',
            file: observationEntry.file,
            jsonPath: `${jsonPath}.quantity.unit`,
            message: `Observation ${observation.id} constants must use a core fixed-point unit.`,
          });
        }
        break;
      case 'ENVIRONMENT':
        if (
          index.environmentVariables.has(scalar.variableId) &&
          !environmentVariables.has(scalar.variableId)
        ) {
          addDiagnostic(diagnostics, {
            code: 'REFERENCE_MISSING',
            file: observationEntry.file,
            jsonPath: `${jsonPath}.variableId`,
            referencedId: scalar.variableId,
            message: `Observation ${observation.id} environment ${scalar.variableId} is not defined by Study ${studyId}.`,
          });
        }
        break;
      case 'POPULATION':
        if (index.entities.has(scalar.contentId) && !rosterEntities.has(scalar.contentId)) {
          addDiagnostic(diagnostics, {
            code: 'REFERENCE_MISSING',
            file: observationEntry.file,
            jsonPath: `${jsonPath}.contentId`,
            referencedId: scalar.contentId,
            message: `Observation ${observation.id} population ${scalar.contentId} is not in Study ${studyId}'s roster.`,
          });
        }
        break;
      case 'DAY':
        break;
    }
  }
}

function validateStudyEvidenceRules(
  studyEntry: ParsedGameContent['studies'][number],
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  const study = studyEntry.value;
  const rosterContentIds = new Set(study.roster.map((record) => record.entityContentId));
  const rosterInteractionAbstractionIds = new Set(
    [...index.interactions.values()]
      .filter(
        ({ value }) =>
          rosterContentIds.has(value.actorContentId) && rosterContentIds.has(value.targetContentId),
      )
      .map(({ value }) => value.abstractionId),
  );
  const studyObservations = study.observationTemplateIds
    .map((observationId) => index.observations.get(observationId)?.value)
    .filter((observation) => observation !== undefined);

  study.evidenceRuleIds.forEach((evidenceRuleId, evidenceRuleIndex) => {
    const evidenceRuleEntry = index.evidenceRules.get(evidenceRuleId);
    if (
      !requireReference(
        index.evidenceRules,
        evidenceRuleId,
        studyEntry.file,
        `$.evidenceRuleIds[${evidenceRuleIndex}]`,
        `Study ${study.id}`,
        diagnostics,
      ) ||
      evidenceRuleEntry === undefined
    ) {
      return;
    }

    const ruleSignalIds = new Set(evidenceRuleEntry.value.signalIds);
    const signalPublicClaimIds = new Set(
      studyObservations
        .filter((observation) => ruleSignalIds.has(observation.signalId))
        .flatMap((observation) => observation.publicClaimIds),
    );
    evidenceRuleEntry.value.abstractionIds.forEach((abstractionId, abstractionIndex) => {
      const abstraction = index.abstractions.get(abstractionId)?.value;
      if (abstraction === undefined) return;
      const jsonPath = `$.abstractionIds[${abstractionIndex}]`;
      if (!rosterInteractionAbstractionIds.has(abstractionId)) {
        addDiagnostic(diagnostics, {
          code: 'REFERENCE_KIND_MISMATCH',
          file: evidenceRuleEntry.file,
          jsonPath,
          referencedId: abstractionId,
          message: `Evidence rule ${evidenceRuleId} abstraction ${abstractionId} is not used by an interaction between members of Study ${study.id}'s roster.`,
        });
      }
      if (!abstraction.evidenceClaimIds.some((claimId) => signalPublicClaimIds.has(claimId))) {
        addDiagnostic(diagnostics, {
          code: 'REFERENCE_KIND_MISMATCH',
          file: evidenceRuleEntry.file,
          jsonPath,
          referencedId: abstractionId,
          message: `Evidence rule ${evidenceRuleId} abstraction ${abstractionId} has no evidence claim shared with its signal observations in Study ${study.id}.`,
        });
      }
    });
  });
}

function expectedInterventionTarget(
  interventionTypeId: InterventionTypeId,
): 'WORLD' | 'HEX' | 'ORGANISM_GROUP' {
  switch (interventionTypeId) {
    case 'intervention.environment.irrigate-patch':
    case 'intervention.environment.drain-patch':
    case 'intervention.environment.shade-patch':
    case 'intervention.biological.place-refuge':
    case 'intervention.biological.temporary-exclosure':
      return 'HEX';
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

function validateObservationsAndEvidence(
  data: ParsedGameContent,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  const signalIds = new Set(data.observations.map((entry) => entry.value.signalId));
  for (const entry of data.observations) {
    validateTrigger(entry.value.trigger, entry.file, '$.trigger', index, diagnostics);
    entry.value.publicClaimIds.forEach((claimId, claimIndex) =>
      validatePublicClaim(
        claimId,
        entry.file,
        `$.publicClaimIds[${claimIndex}]`,
        index,
        diagnostics,
      ),
    );
  }
  for (const entry of data.evidenceRules) {
    if (entry.value.minimumIndependentSignals > entry.value.signalIds.length) {
      addDiagnostic(diagnostics, {
        code: 'REFERENCE_KIND_MISMATCH',
        file: entry.file,
        jsonPath: '$.minimumIndependentSignals',
        message: 'minimumIndependentSignals cannot exceed the number of distinct signals.',
      });
    }
    entry.value.signalIds.forEach((signalId, signalIndex) => {
      if (!signalIds.has(signalId)) {
        addDiagnostic(diagnostics, {
          code: 'REFERENCE_MISSING',
          file: entry.file,
          jsonPath: `$.signalIds[${signalIndex}]`,
          referencedId: signalId,
          message: `Evidence rule ${entry.value.id} references missing signal ${signalId}.`,
        });
      }
    });
    entry.value.abstractionIds.forEach((abstractionId, abstractionIndex) =>
      requireReference(
        index.abstractions,
        abstractionId,
        entry.file,
        `$.abstractionIds[${abstractionIndex}]`,
        `Evidence rule ${entry.value.id}`,
        diagnostics,
      ),
    );
  }
}

function validateAbstractions(
  data: ParsedGameContent,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  for (const entry of data.abstractions) {
    entry.value.evidenceClaimIds.forEach((claimId, claimIndex) =>
      requireReference(
        index.claims,
        claimId,
        entry.file,
        `$.evidenceClaimIds[${claimIndex}]`,
        `Abstraction ${entry.value.id}`,
        diagnostics,
      ),
    );
  }
}

function validateManifest(
  data: ParsedGameContent,
  index: ValidationIndex,
  diagnostics: ContentDiagnostic[],
): void {
  const manifest = data.manifest.value;
  const study = index.studies.get(manifest.studyId);
  if (
    !requireReference(
      index.studies,
      manifest.studyId,
      data.manifest.file,
      '$.studyId',
      'Manifest',
      diagnostics,
    )
  ) {
    return;
  }
  if (study?.value.observationPeriodDays !== manifest.observationDays) {
    addDiagnostic(diagnostics, {
      code: 'REFERENCE_KIND_MISMATCH',
      file: data.manifest.file,
      jsonPath: '$.observationDays',
      referencedId: manifest.studyId,
      message: 'Manifest observationDays must match the selected Study.',
    });
  }
  if (manifest.advanceCount !== manifest.observationDays - 1) {
    addDiagnostic(diagnostics, {
      code: 'REFERENCE_KIND_MISMATCH',
      file: data.manifest.file,
      jsonPath: '$.advanceCount',
      message: 'advanceCount must equal observationDays - 1.',
    });
  }
}

/** Validates content references, recorded Gate use and authored units without repairing data. */
export function validateGameContent(data: ParsedGameContent): readonly ContentDiagnostic[] {
  const diagnostics: ContentDiagnostic[] = [];
  const index = buildIndex(data, diagnostics);
  validateManifest(data, index, diagnostics);
  for (const entity of data.entities) validateEntity(entity, index, diagnostics);
  for (const interaction of data.interactions) {
    validateInteraction(interaction, index, diagnostics);
  }
  for (const study of data.studies) validateStudy(study, index, diagnostics);
  validateObservationsAndEvidence(data, index, diagnostics);
  validateAbstractions(data, index, diagnostics);
  return sortContentDiagnostics(diagnostics);
}
