import {
  canonicalSerialize,
  hashCanonical,
  type FixedPoint,
  type InitialWorld,
  type InterventionEffectDefinition,
  type ObservationDefinition,
  type ObservationScalar,
  type ObservationTrigger,
  type Sha256Hash,
  type SimulationContent,
  type SimulationInterventionDefinition,
} from '@terrarium/simulation-core';
import type { ScienceSubject } from '@terrarium/science-data';

import type {
  AuthoredQuantity,
  EvidenceRule,
  GameplayAbstraction,
  ModelEffect,
  ObservationTemplate,
  ScalarExpression,
  StudyDefinition,
  TriggerExpression,
} from '../schemas/index.js';
import { sortContentDiagnostics } from './diagnostics.js';
import type { ContentDiagnostic } from './diagnostics.js';
import { asCoreFixedPoint, compileQuantity } from './fixed-point.js';
import { parseGameContent } from './parse.js';
import type {
  CompileGameContentResult,
  CompiledContentBundle,
  GameContentCompilerInput,
  ParsedGameContent,
  PlayerOrganismContent,
  RuntimeInteractionDefinition,
  RuntimeModelEffect,
  RuntimeObservationTemplate,
  RuntimeOrganismDefinition,
  RuntimeQuantity,
  RuntimeScalarExpression,
  RuntimeStudyDefinition,
  RuntimeTriggerExpression,
} from './types.js';
import { validateGameContent } from './validate.js';

const HASH_PLACEHOLDER = '0'.repeat(64) as Sha256Hash;

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortedBy<T>(values: readonly T[], key: (value: T) => string): readonly T[] {
  return [...values].sort((left, right) => compareText(key(left), key(right)));
}

function sortedRecord<T>(entries: readonly (readonly [string, T])[]): Readonly<Record<string, T>> {
  return Object.fromEntries(
    [...entries].sort(([left], [right]) => compareText(left, right)),
  ) as Readonly<Record<string, T>>;
}

function mustCompileQuantity(quantity: AuthoredQuantity): RuntimeQuantity {
  const diagnostics: never[] = [];
  const compiled = compileQuantity(quantity, '', '$', diagnostics);
  if (compiled === undefined) throw new Error('Validated quantity did not compile.');
  return compiled;
}

function compileScalar(expression: ScalarExpression): RuntimeScalarExpression {
  if (expression.kind === 'CONSTANT') {
    return { kind: 'CONSTANT', quantity: mustCompileQuantity(expression.quantity) };
  }
  return { ...expression };
}

function compileTrigger(trigger: TriggerExpression): RuntimeTriggerExpression {
  switch (trigger.kind) {
    case 'ALWAYS':
      return { kind: 'ALWAYS' };
    case 'COMPARE':
      return {
        kind: 'COMPARE',
        operator: trigger.operator,
        left: compileScalar(trigger.left),
        right: compileScalar(trigger.right),
      };
  }
}

function compileObservationScalar(expression: RuntimeScalarExpression): ObservationScalar {
  switch (expression.kind) {
    case 'CONSTANT':
      return {
        kind: 'CONSTANT',
        quantity: asCoreFixedPoint(expression.quantity),
      };
    case 'ENVIRONMENT':
      return {
        kind: 'ENVIRONMENT',
        variableId: expression.variableId,
        scope: expression.scope === 'TARGET_CELL' ? 'EACH_CELL' : 'WORLD_AVERAGE',
      };
    case 'POPULATION':
    case 'DAY':
      return { ...expression };
  }
}

function compileObservationTrigger(trigger: RuntimeTriggerExpression): ObservationTrigger {
  switch (trigger.kind) {
    case 'ALWAYS':
      return { kind: 'ALWAYS' };
    case 'COMPARE':
      return {
        kind: 'COMPARE',
        operator: trigger.operator,
        left: compileObservationScalar(trigger.left),
        right: compileObservationScalar(trigger.right),
      };
  }
}

function compileCoreObservation(observation: RuntimeObservationTemplate): ObservationDefinition {
  return {
    observationId: observation.id,
    role: observation.role,
    signalId: observation.signalId,
    trigger: compileObservationTrigger(observation.trigger),
    cooldownDays: observation.cooldownDays,
  };
}

function compileEffect(effect: ModelEffect): InterventionEffectDefinition {
  switch (effect.kind) {
    case 'CHANGE_ENVIRONMENT':
      return { ...effect, delta: asCoreFixedPoint(mustCompileQuantity(effect.delta)) };
    case 'CHANGE_POPULATION':
      return { ...effect, delta: asCoreFixedPoint(mustCompileQuantity(effect.delta)) };
    case 'RELOCATE_GROUP':
      return { kind: effect.kind };
    case 'PLACE_REFUGE':
      return {
        kind: effect.kind,
        beneficiaryContentIds: [...effect.beneficiaryContentIds].sort(compareText),
        suitabilityBonus: asCoreFixedPoint(mustCompileQuantity(effect.suitabilityBonus)),
        durationDays: effect.durationDays,
      };
    case 'PLACE_EXCLOSURE':
      return {
        kind: effect.kind,
        excludedContentIds: [...effect.excludedContentIds].sort(compareText),
        durationDays: effect.durationDays,
      };
  }
}

function compileEffects(effects: readonly ModelEffect[]): readonly RuntimeModelEffect[] {
  return effects
    .map(compileEffect)
    .sort((left, right) => compareText(canonicalSerialize(left), canonicalSerialize(right)));
}

function compileSimulationIntervention(
  intervention: StudyDefinition['interventions'][number],
): SimulationInterventionDefinition {
  return {
    interventionTypeId: intervention.id,
    target: intervention.target === 'HEX' ? 'CELL' : intervention.target,
    parameters: sortedBy(intervention.parameters, (parameter) => parameter.id).map((parameter) => ({
      parameterId: parameter.id,
      minimum: mustCompileQuantity(parameter.minimum).value,
      maximum: mustCompileQuantity(parameter.maximum).value,
      step: mustCompileQuantity(parameter.step).value,
    })),
    effects: compileEffects(intervention.modelEffects),
  };
}

function compileOrganisms(
  data: ParsedGameContent,
): Readonly<Record<string, RuntimeOrganismDefinition>> {
  const subjects = new Map<string, ScienceSubject>([
    ...data.scienceData.taxonomy.taxa.map((subject) => [subject.id, subject] as const),
    ...data.scienceData.taxonomy.functionalGroups.map((subject) => [subject.id, subject] as const),
  ]);
  const interactionIdsByContentId = new Map<string, string[]>();
  for (const { value: interaction } of data.interactions) {
    for (const contentId of [interaction.actorContentId, interaction.targetContentId]) {
      const ids = interactionIdsByContentId.get(contentId) ?? [];
      ids.push(interaction.id);
      interactionIdsByContentId.set(contentId, ids);
    }
  }

  return sortedRecord(
    data.entities.map(({ value: entity }) => {
      const subject = subjects.get(entity.scienceSubjectId);
      if (subject === undefined) throw new Error('Validated entity subject is missing.');
      const parameters = sortedRecord(
        Object.entries(entity.gameplay.parameters).map(([name, parameter]) => [
          name,
          mustCompileQuantity(parameter.quantity),
        ]),
      );
      return [
        entity.contentId,
        {
          contentId: entity.contentId,
          rosterSlotId: entity.rosterSlotId,
          entityKind: entity.entityKind,
          scienceSubjectId: entity.scienceSubjectId,
          gateStatus: subject.scienceGate.gateStatus as 'APPROVED' | 'HOLD',
          playerVisibility: subject.scienceGate.playerVisibility as
            'PUBLIC_SPECIES' | 'PUBLIC_FUNCTIONAL_GROUP',
          role: entity.gameplay.role,
          parameters,
          interactionIds: [...(interactionIdsByContentId.get(entity.contentId) ?? [])].sort(
            compareText,
          ),
        },
      ] as const;
    }),
  );
}

function compileInteractions(data: ParsedGameContent): readonly RuntimeInteractionDefinition[] {
  return sortedBy(data.interactions, (entry) => entry.value.id).map(({ value: interaction }) => ({
    id: interaction.id,
    actorContentId: interaction.actorContentId,
    targetContentId: interaction.targetContentId,
    kind: interaction.kind,
    evidenceClaimIds: [...interaction.evidenceClaimIds].sort(compareText),
    rule: {
      trigger: compileTrigger(interaction.rule.trigger),
      effect: interaction.rule.effect.map(compileEffect),
      delayDays: interaction.rule.delayDays,
      priority: interaction.rule.priority,
    },
    abstractionId: interaction.abstractionId,
  }));
}

function compileCoreFixedPoint(quantity: AuthoredQuantity): FixedPoint {
  return asCoreFixedPoint(mustCompileQuantity(quantity));
}

function compileSimulationContent(
  study: StudyDefinition,
  observations: ReadonlyMap<string, RuntimeObservationTemplate>,
  contentHash: Sha256Hash,
): SimulationContent {
  return {
    schemaVersion: 1,
    engineContractVersion: 1,
    contentHash,
    studyId: study.id,
    observationPeriodDays: study.observationPeriodDays,
    environmentVariables: sortedBy(
      study.initialEnvironment.variables,
      (variable) => variable.variableId,
    ).map((variable) => ({
      variableId: variable.variableId,
      unit: variable.unit,
      minimum: compileCoreFixedPoint(variable.minimum),
      maximum: compileCoreFixedPoint(variable.maximum),
      bands: [...variable.bands]
        .map((band) => ({
          band: band.band,
          maximumInclusive: compileCoreFixedPoint(band.maximumInclusive),
        }))
        .sort(
          (left, right) =>
            left.maximumInclusive.value - right.maximumInclusive.value ||
            compareText(left.band, right.band),
        ),
    })),
    environmentProgressions: sortedBy(
      study.simulationRules.environmentProgressions,
      (rule) => rule.ruleId,
    ).map((rule) => ({
      ruleId: rule.ruleId,
      variableId: rule.variableId,
      targetCellIds: [...rule.targetCellIds].sort(compareText),
      deltaPerDay: compileCoreFixedPoint(rule.deltaPerDay),
    })),
    populationProgressions: sortedBy(
      study.simulationRules.populationProgressions,
      (rule) => rule.ruleId,
    ).map((rule) => ({
      ruleId: rule.ruleId,
      stage: rule.stage,
      targetContentId: rule.targetContentId,
      magnitudePerDay: compileCoreFixedPoint(rule.magnitudePerDay),
      minimumPopulation: compileCoreFixedPoint(rule.minimumPopulation),
      maximumPopulation: compileCoreFixedPoint(rule.maximumPopulation),
    })),
    interventions: sortedBy(study.interventions, (intervention) => intervention.id).map(
      compileSimulationIntervention,
    ),
    observations: study.observationTemplateIds
      .map((id) => observations.get(id))
      .filter((observation): observation is RuntimeObservationTemplate => observation !== undefined)
      .map(compileCoreObservation)
      .sort((left, right) => compareText(left.observationId, right.observationId)),
  };
}

function compileInitialWorld(study: StudyDefinition): InitialWorld {
  const cells = sortedBy(study.grid.cells, (cell) => cell.cellId);
  return {
    day: 1,
    layout: study.grid.layout,
    width: study.grid.width,
    height: study.grid.height,
    cells: cells.map((cell) => ({
      cellId: cell.cellId,
      coordinate: { ...cell.coordinate },
      terrain: cell.terrain,
      environment: sortedBy(cell.environment, (entry) => entry.variableId).map((entry) => ({
        variableId: entry.variableId,
        value: compileCoreFixedPoint(entry.value),
      })),
    })),
    populations: sortedBy(study.roster, (entry) => entry.initialGroupId).map((entry) => ({
      groupId: entry.initialGroupId,
      contentId: entry.entityContentId,
      cellId: entry.initialCellId,
      population: compileCoreFixedPoint(entry.initialPopulation),
    })),
  };
}

function compileObservation(observation: ObservationTemplate): RuntimeObservationTemplate {
  return {
    id: observation.id,
    role: observation.role,
    trigger: compileTrigger(observation.trigger),
    salience: observation.salience,
    cooldownDays: observation.cooldownDays,
    signalId: observation.signalId,
    presentation: { ...observation.presentation },
    publicClaimIds: [...observation.publicClaimIds].sort(compareText),
  };
}

function compileStudies(
  data: ParsedGameContent,
  contentHash: Sha256Hash,
): Readonly<Record<string, RuntimeStudyDefinition>> {
  const observations = new Map(
    data.observations.map((entry) => {
      const observation = compileObservation(entry.value);
      return [observation.id, observation] as const;
    }),
  );
  const evidenceRules = new Map(data.evidenceRules.map((entry) => [entry.value.id, entry.value]));
  return sortedRecord(
    data.studies.map(({ value: study }) => [
      study.id,
      {
        id: study.id,
        simulationContent: compileSimulationContent(study, observations, contentHash),
        initialWorld: compileInitialWorld(study),
        interventions: sortedBy(study.interventions, (intervention) => intervention.id).map(
          (intervention) => ({
            id: intervention.id,
            role: intervention.role,
            target: intervention.target,
            capacityCost: intervention.capacityCost,
            parameters: sortedBy(intervention.parameters, (parameter) => parameter.id).map(
              (parameter) => ({
                id: parameter.id,
                minimum: mustCompileQuantity(parameter.minimum),
                maximum: mustCompileQuantity(parameter.maximum),
                step: mustCompileQuantity(parameter.step),
              }),
            ),
            validationRule: compileTrigger(intervention.validationRule),
            modelEffects: compileEffects(intervention.modelEffects),
          }),
        ),
        constraints: sortedBy(study.constraints, (constraint) => constraint.id).map(
          (constraint) => ({ id: constraint.id, rule: compileTrigger(constraint.rule) }),
        ),
        outcomeRules: [...study.outcomeRules]
          .sort((left, right) => left.priority - right.priority || compareText(left.id, right.id))
          .map((rule) => ({
            id: rule.id,
            outcome: rule.outcome,
            terminal: rule.terminal,
            priority: rule.priority,
            when: compileTrigger(rule.when),
            reasonIds: [...rule.reasonIds].sort(compareText),
          })),
        observationTemplates: study.observationTemplateIds
          .map((id) => observations.get(id))
          .filter(
            (observation): observation is RuntimeObservationTemplate => observation !== undefined,
          )
          .sort((left, right) => compareText(left.id, right.id)),
        evidenceRules: study.evidenceRuleIds
          .map((id) => evidenceRules.get(id))
          .filter((rule): rule is EvidenceRule => rule !== undefined)
          .map((rule) => ({
            ...rule,
            signalIds: [...rule.signalIds].sort(compareText),
            abstractionIds: [...rule.abstractionIds].sort(compareText),
          }))
          .sort((left, right) => compareText(left.id, right.id)),
      },
    ]),
  );
}

function preferredCommonName(commonNames: Readonly<Record<string, string>>): string {
  const preferred = commonNames['zh-Hans'] ?? commonNames.en;
  if (preferred !== undefined) return preferred;
  const first = Object.entries(commonNames).sort(([left], [right]) => compareText(left, right))[0];
  if (first === undefined) throw new Error('Validated species has no common name.');
  return first[1];
}

function compilePlayerOrganisms(
  data: ParsedGameContent,
): Readonly<Record<string, PlayerOrganismContent>> {
  const subjects = new Map<string, ScienceSubject>([
    ...data.scienceData.taxonomy.taxa.map((subject) => [subject.id, subject] as const),
    ...data.scienceData.taxonomy.functionalGroups.map((subject) => [subject.id, subject] as const),
  ]);
  const claims = new Map(data.scienceData.claims.claims.map((claim) => [claim.id, claim]));

  return sortedRecord(
    data.entities.map(({ value: entity }) => {
      const subject = subjects.get(entity.scienceSubjectId);
      if (subject === undefined) throw new Error('Validated entity subject is missing.');
      const facts = entity.science.playerFacts.map((fact) => {
        const sourceIds = new Set<string>();
        for (const claimId of fact.claimIds) {
          const claim = claims.get(claimId);
          if (claim === undefined) throw new Error('Validated player claim is missing.');
          for (const sourceId of claim.sourceIds) sourceIds.add(sourceId);
        }
        return {
          text: fact.text,
          claimIds: [...fact.claimIds].sort(compareText),
          sourceIds: [...sourceIds].sort(compareText),
        };
      });
      const sourceIds = [...new Set(facts.flatMap((fact) => fact.sourceIds))].sort(compareText);
      const commonName =
        subject.rank === 'species'
          ? preferredCommonName(subject.commonNames)
          : (subject.scienceGate.proxyPolicy?.publicLabel ?? '');
      const base = {
        contentId: entity.contentId,
        rosterSlotId: entity.rosterSlotId,
        entityKind: entity.entityKind,
        commonName,
        facts,
        sourceIds,
      };
      return [
        entity.contentId,
        subject.rank === 'species'
          ? { ...base, scientificName: subject.acceptedScientificName }
          : base,
      ] as const;
    }),
  );
}

function compilePlayerStudies(data: ParsedGameContent) {
  return sortedRecord(
    data.studies.map(({ value: study }) => [
      study.id,
      {
        studyId: study.id,
        title: study.title,
        researchQuestion: study.researchQuestion,
        observationPeriodDays: study.observationPeriodDays,
        roster: sortedBy(study.roster, (entry) => entry.slotId).map((entry) => ({
          slotId: entry.slotId,
          entityContentId: entry.entityContentId,
        })),
        interventions: sortedBy(study.interventions, (entry) => entry.id).map((entry) => ({
          id: entry.id,
          role: entry.role,
          target: entry.target,
          capacityCost: entry.capacityCost,
          playerText: entry.playerText,
        })),
      },
    ]),
  );
}

function compilePlayerSources(
  data: ParsedGameContent,
  organisms: Readonly<Record<string, PlayerOrganismContent>>,
) {
  const visibleSourceIds = new Set(
    Object.values(organisms).flatMap((organism) => organism.sourceIds),
  );
  return sortedRecord(
    data.scienceData.sources.sources
      .filter((source) => visibleSourceIds.has(source.id))
      .map((source) => [
        source.id,
        {
          sourceId: source.id,
          title: source.citation,
          year: source.year,
          locatorUrl: source.url,
        },
      ]),
  );
}

function compileAbstractions(
  data: ParsedGameContent,
): Readonly<Record<string, GameplayAbstraction>> {
  return sortedRecord(
    data.abstractions.map(({ value }) => [
      value.id,
      { ...value, evidenceClaimIds: [...value.evidenceClaimIds].sort(compareText) },
    ]),
  );
}

function compileAudit(data: ParsedGameContent) {
  const claimIds = new Set<string>();
  for (const { value: entity } of data.entities) {
    for (const claimId of entity.science.claimIds) claimIds.add(claimId);
  }
  for (const { value: interaction } of data.interactions) {
    for (const claimId of interaction.evidenceClaimIds) claimIds.add(claimId);
  }
  for (const { value: abstraction } of data.abstractions) {
    for (const claimId of abstraction.evidenceClaimIds) claimIds.add(claimId);
  }
  for (const { value: observation } of data.observations) {
    for (const claimId of observation.publicClaimIds) claimIds.add(claimId);
  }
  const claims = new Map(data.scienceData.claims.claims.map((claim) => [claim.id, claim]));
  const sourceIds = new Set<string>();
  for (const claimId of claimIds) {
    const claim = claims.get(claimId);
    if (claim === undefined) throw new Error('Validated audit claim is missing.');
    for (const sourceId of claim.sourceIds) sourceIds.add(sourceId);
  }
  return {
    scienceSubjectIds: [
      ...new Set(data.entities.map((entry) => entry.value.scienceSubjectId)),
    ].sort(compareText),
    abstractionIds: data.abstractions.map((entry) => entry.value.id).sort(compareText),
    sourceIds: [...sourceIds].sort(compareText),
  };
}

function compileBundleWithHash(
  data: ParsedGameContent,
  generatedAt: string,
  contentHash: Sha256Hash,
): CompiledContentBundle {
  const organisms = compilePlayerOrganisms(data);
  return {
    manifest: {
      ...data.manifest.value,
      generatedAt,
      contentHash,
    },
    runtime: {
      organisms: compileOrganisms(data),
      interactions: compileInteractions(data),
      studies: compileStudies(data, contentHash),
      abstractions: compileAbstractions(data),
    },
    player: {
      organisms,
      studies: compilePlayerStudies(data),
      sources: compilePlayerSources(data, organisms),
    },
    audit: compileAudit(data),
  };
}

function hashPayload(bundle: CompiledContentBundle) {
  return {
    manifest: {
      schemaVersion: bundle.manifest.schemaVersion,
      contentVersion: bundle.manifest.contentVersion,
      engineContractVersion: bundle.manifest.engineContractVersion,
      studyId: bundle.manifest.studyId,
      observationDays: bundle.manifest.observationDays,
      advanceCount: bundle.manifest.advanceCount,
      interventionCapacityPerRolePerDay: bundle.manifest.interventionCapacityPerRolePerDay,
      reconnectGraceSeconds: bundle.manifest.reconnectGraceSeconds,
      roleBinding: bundle.manifest.roleBinding,
      durableSaveResume: bundle.manifest.durableSaveResume,
    },
    runtime: {
      ...bundle.runtime,
      studies: sortedRecord(
        Object.entries(bundle.runtime.studies).map(([studyId, study]) => [
          studyId,
          {
            ...study,
            simulationContent: {
              schemaVersion: study.simulationContent.schemaVersion,
              engineContractVersion: study.simulationContent.engineContractVersion,
              studyId: study.simulationContent.studyId,
              observationPeriodDays: study.simulationContent.observationPeriodDays,
              environmentVariables: study.simulationContent.environmentVariables,
              environmentProgressions: study.simulationContent.environmentProgressions,
              populationProgressions: study.simulationContent.populationProgressions,
              interventions: study.simulationContent.interventions,
              observations: study.simulationContent.observations,
            },
          },
        ]),
      ),
    },
    player: bundle.player,
    audit: bundle.audit,
  };
}

function validateCompiledPlayerProjection(
  bundle: CompiledContentBundle,
  data: ParsedGameContent,
): readonly ContentDiagnostic[] {
  const encoded = JSON.stringify(bundle.player);
  const diagnostics: ContentDiagnostic[] = [];
  const prohibitedTaxonomy = [
    ...data.scienceData.taxonomy.taxa
      .filter(
        (subject) =>
          subject.scienceGate.gateStatus !== 'APPROVED' ||
          subject.scienceGate.playerVisibility !== 'PUBLIC_SPECIES',
      )
      .flatMap((subject) => [
        subject.id,
        subject.acceptedScientificName,
        ...Object.values(subject.commonNames),
        ...subject.nameHistory.map((history) => history.name),
      ]),
    ...data.scienceData.taxonomy.functionalGroups.map((subject) => subject.id),
  ];
  for (const token of prohibitedTaxonomy) {
    if (encoded.includes(token)) {
      diagnostics.push({
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: 'compiled/player',
        jsonPath: '$',
        referencedId: token,
        message: `Player projection contains prohibited taxonomy token ${token}.`,
      });
    }
  }
  for (const claim of data.scienceData.claims.claims) {
    if (
      claim.confidence === 'LOW' &&
      (encoded.includes(claim.id) || encoded.includes(claim.statement))
    ) {
      diagnostics.push({
        code: 'LOW_CONFIDENCE_PUBLIC_CLAIM',
        file: 'compiled/player',
        jsonPath: '$',
        referencedId: claim.id,
        message: `Player projection contains LOW-confidence claim ${claim.id}.`,
      });
    }
  }
  return sortContentDiagnostics(diagnostics);
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
}

/**
 * Compiles strict authored inputs into immutable runtime/player/audit projections.
 * `generatedAt` is metadata; canonical bytes and the SHA-256 hash exclude it and hash fields.
 */
export function compileGameContent(input: GameContentCompilerInput): CompileGameContentResult {
  const parsed = parseGameContent(input);
  if (!parsed.success) return parsed;

  const diagnostics = validateGameContent(parsed.data);
  if (diagnostics.length > 0) {
    return { success: false, diagnostics: sortContentDiagnostics(diagnostics) };
  }

  const unhashedBundle = compileBundleWithHash(parsed.data, input.generatedAt, HASH_PLACEHOLDER);
  const playerDiagnostics = validateCompiledPlayerProjection(unhashedBundle, parsed.data);
  if (playerDiagnostics.length > 0) {
    return { success: false, diagnostics: playerDiagnostics };
  }
  const payload = hashPayload(unhashedBundle);
  const canonicalText = canonicalSerialize(payload);
  const contentHash = hashCanonical(payload);
  const canonicalBytes = new TextEncoder().encode(canonicalText);
  const bundle = compileBundleWithHash(parsed.data, input.generatedAt, contentHash);

  return {
    success: true,
    bundle: deepFreeze(bundle) as CompiledContentBundle,
    canonicalBytes,
    canonicalText,
    contentHash,
    diagnostics: [],
  };
}
