/// <reference types="node" />

import { readFileSync } from 'node:fs';

import { scienceDataDocumentsSchema, type ScienceDataDocuments } from '@terrarium/science-data';
import { createSimulation, resolveDay } from '@terrarium/simulation-core';
import { describe, expect, it } from 'vitest';

import { playableEntityDefinitionSchema } from '../schemas/index.js';
import { compileGameContent } from './compile.js';
import type { ContentDiagnosticCode } from './diagnostics.js';
import type { AuthoredContentSource, GameContentCompilerInput } from './types.js';

function readScienceJson(relativeUrl: string): unknown {
  return JSON.parse(readFileSync(new URL(relativeUrl, import.meta.url), 'utf8')) as unknown;
}

function scienceFixture(): ScienceDataDocuments {
  return scienceDataDocumentsSchema.parse({
    sources: readScienceJson('../../../science-data/evidence/sources.json'),
    claims: readScienceJson('../../../science-data/evidence/claims.json'),
    taxonomy: readScienceJson('../../../science-data/taxonomy/taxa.json'),
    geography: readScienceJson('../../../science-data/geography/geography.json'),
    habitat: readScienceJson('../../../science-data/habitat/habitats.json'),
    diet: readScienceJson('../../../science-data/diet/diet.json'),
    interactions: readScienceJson('../../../science-data/interactions/interactions.json'),
  });
}

function cellsFixture(): readonly unknown[] {
  return Array.from({ length: 49 }, (_, index) => {
    const column = index % 7;
    const row = Math.floor(index / 7);
    return {
      cellId: `cell.study01.c${column}-r${row}`,
      coordinate: { column, row },
      terrain: index === 0 ? 'RICE' : 'SHALLOW_WATER',
      environment: [
        {
          variableId: 'environment.study01.water',
          value: { value: 0.6, unit: 'ratio' },
        },
      ],
    };
  });
}

function compilerFixture(): GameContentCompilerInput {
  return {
    generatedAt: '2026-08-13T12:00:00.000Z',
    scienceData: scienceFixture(),
    sources: {
      manifest: {
        file: 'content/manifest.json',
        value: {
          schemaVersion: 1,
          contentVersion: 'phase0.1',
          engineContractVersion: 1,
          studyId: 'study.jp-paddy.living-paddy',
          observationDays: 4,
          advanceCount: 3,
          interventionCapacityPerRolePerDay: 2,
          reconnectGraceSeconds: 120,
          roleBinding: 'LOCK_ON_FIRST_SELECTION',
          durableSaveResume: false,
        },
      },
      entities: [
        {
          file: 'content/entities/rice.json',
          value: {
            schemaVersion: 1,
            contentId: 'organism.jp-paddy.rice',
            rosterSlotId: 'slot.jp-paddy.rice',
            entityKind: 'species',
            scienceSubjectId: 'taxon.jp.oryza-sativa',
            science: {
              claimIds: ['claim.science.rice-paddy-habitat'],
              playerFacts: [
                {
                  text: '水稻构成浅水水田的生产者结构。',
                  claimIds: ['claim.science.rice-paddy-habitat'],
                },
              ],
              limitations: ['游戏中的生长速度不是田间系数。'],
            },
            gameplay: {
              role: 'PRODUCER',
              parameters: {
                growth: {
                  quantity: { value: 0.1, unit: 'ratio' },
                  classification: 'GAMEPLAY_ONLY',
                  rationale: 'Makes a short Study legible.',
                },
              },
            },
          },
        },
        {
          file: 'content/entities/chironomid-proxy.json',
          value: {
            schemaVersion: 1,
            contentId: 'organism.jp-paddy.chironomid-proxy',
            rosterSlotId: 'slot.jp-paddy.chironomid',
            entityKind: 'functional_group',
            scienceSubjectId: 'taxon.jp-paddy.chironomid-guild',
            science: {
              claimIds: [
                'claim.science.midge-paddy-functional-group',
                'claim.science.model-chironomid-spider-subsidy',
              ],
              playerFacts: [
                {
                  text: '水田摇蚊功能群会响应水田保水状态。',
                  claimIds: ['claim.science.midge-paddy-functional-group'],
                },
              ],
              limitations: ['只表示功能群，不表示任何候选种。'],
            },
            gameplay: {
              role: 'AQUATIC_INSECT_GUILD',
              parameters: {
                emergence: {
                  quantity: { value: 0.125, unit: 'ratio' },
                  classification: 'GAMEPLAY_ONLY',
                  rationale: 'Compresses emergence into the Study timescale.',
                },
              },
            },
            proxyUsage: {
              allowedStudyIds: ['study.jp-paddy.living-paddy'],
            },
          },
        },
      ],
      interactions: [
        {
          file: 'content/interactions/water-guild.json',
          value: {
            id: 'interaction.study01.water-guild',
            actorContentId: 'organism.jp-paddy.rice',
            targetContentId: 'organism.jp-paddy.chironomid-proxy',
            kind: 'HABITAT_DEPENDENCY',
            evidenceClaimIds: ['claim.science.midge-paddy-functional-group'],
            rule: {
              trigger: {
                kind: 'COMPARE',
                operator: 'GTE',
                left: {
                  kind: 'ENVIRONMENT',
                  variableId: 'environment.study01.water',
                  scope: 'WORLD_AVERAGE',
                },
                right: { kind: 'CONSTANT', quantity: { value: 0.5, unit: 'ratio' } },
              },
              effect: [
                {
                  kind: 'CHANGE_POPULATION',
                  contentId: 'organism.jp-paddy.chironomid-proxy',
                  target: 'ALL_GROUPS',
                  delta: { value: 0.1, unit: 'population_milli' },
                },
              ],
              delayDays: 0,
              priority: 10,
            },
            abstractionId: 'abstraction.study01.water-guild',
          },
        },
      ],
      studies: [
        {
          file: 'content/studies/study-01.json',
          value: {
            id: 'study.jp-paddy.living-paddy',
            title: 'Living Paddy',
            researchQuestion: 'Can this miniature paddy remain stable?',
            observationPeriodDays: 4,
            roster: [
              {
                slotId: 'slot.jp-paddy.rice',
                entityContentId: 'organism.jp-paddy.rice',
                initialGroupId: 'group.study01.rice',
                initialCellId: 'cell.study01.c0-r0',
                initialPopulation: { value: 2, unit: 'population_milli' },
                allowed: true,
              },
              {
                slotId: 'slot.jp-paddy.chironomid',
                entityContentId: 'organism.jp-paddy.chironomid-proxy',
                initialGroupId: 'group.study01.chironomid',
                initialCellId: 'cell.study01.c1-r0',
                initialPopulation: { value: 5, unit: 'population_milli' },
                allowed: true,
              },
            ],
            grid: {
              layout: 'HEX_ODD_R',
              width: 7,
              height: 7,
              cells: cellsFixture(),
            },
            initialEnvironment: {
              variables: [
                {
                  variableId: 'environment.study01.water',
                  unit: 'ratio',
                  minimum: { value: 0, unit: 'ratio' },
                  maximum: { value: 1, unit: 'ratio' },
                  bands: [
                    { band: 'DRY', maximumInclusive: { value: 0.3, unit: 'ratio' } },
                    { band: 'WET', maximumInclusive: { value: 1, unit: 'ratio' } },
                  ],
                },
              ],
            },
            simulationRules: {
              environmentProgressions: [
                {
                  ruleId: 'rule.study01.water-loss',
                  variableId: 'environment.study01.water',
                  targetCellIds: ['cell.study01.c0-r0'],
                  deltaPerDay: { value: -0.05, unit: 'ratio' },
                },
              ],
              populationProgressions: [
                {
                  ruleId: 'rule.study01.guild-growth',
                  stage: 'REPRODUCTION',
                  targetContentId: 'organism.jp-paddy.chironomid-proxy',
                  magnitudePerDay: { value: 0.1, unit: 'population_milli' },
                  minimumPopulation: { value: 0, unit: 'population_milli' },
                  maximumPopulation: { value: 20, unit: 'population_milli' },
                },
              ],
            },
            interventions: [
              {
                id: 'intervention.environment.irrigate-patch',
                role: 'ENVIRONMENTAL',
                target: 'HEX',
                capacityCost: 1,
                parameters: [
                  {
                    id: 'parameter.study01.water-delta',
                    label: 'Water retained',
                    minimum: { value: 0.05, unit: 'ratio' },
                    maximum: { value: 0.2, unit: 'ratio' },
                    step: { value: 0.05, unit: 'ratio' },
                  },
                ],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [
                  {
                    kind: 'CHANGE_ENVIRONMENT',
                    variableId: 'environment.study01.water',
                    target: 'SELECTED_HEX',
                    delta: { value: 0.1, unit: 'ratio' },
                  },
                ],
                playerText: 'Retain shallow water in one hex.',
              },
              {
                id: 'intervention.environment.drain-patch',
                role: 'ENVIRONMENTAL',
                target: 'HEX',
                capacityCost: 1,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [
                  {
                    kind: 'CHANGE_ENVIRONMENT',
                    variableId: 'environment.study01.water',
                    target: 'SELECTED_HEX',
                    delta: { value: -0.1, unit: 'ratio' },
                  },
                ],
                playerText: 'Drain shallow water from one hex.',
              },
              {
                id: 'intervention.environment.shade-patch',
                role: 'ENVIRONMENTAL',
                target: 'HEX',
                capacityCost: 1,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [
                  {
                    kind: 'CHANGE_ENVIRONMENT',
                    variableId: 'environment.study01.water',
                    target: 'SELECTED_HEX',
                    delta: { value: 0.05, unit: 'ratio' },
                  },
                ],
                playerText: 'Shade one hex.',
              },
              {
                id: 'intervention.environment.no-intervention',
                role: 'ENVIRONMENTAL',
                target: 'WORLD',
                capacityCost: 0,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [],
                playerText: 'Leave environmental conditions unchanged today.',
              },
              {
                id: 'intervention.biological.relocate-cluster',
                role: 'BIOLOGICAL',
                target: 'ORGANISM_GROUP',
                capacityCost: 1,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [{ kind: 'RELOCATE_GROUP' }],
                playerText: 'Relocate one organism group.',
              },
              {
                id: 'intervention.biological.place-refuge',
                role: 'BIOLOGICAL',
                target: 'HEX',
                capacityCost: 1,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [
                  {
                    kind: 'PLACE_REFUGE',
                    beneficiaryContentIds: ['organism.jp-paddy.chironomid-proxy'],
                    suitabilityBonus: { value: 0.7, unit: 'ratio' },
                    durationDays: 2,
                  },
                ],
                playerText: 'Place a temporary refuge in one hex.',
              },
              {
                id: 'intervention.biological.temporary-exclosure',
                role: 'BIOLOGICAL',
                target: 'HEX',
                capacityCost: 2,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [
                  {
                    kind: 'PLACE_EXCLOSURE',
                    excludedContentIds: ['organism.jp-paddy.chironomid-proxy'],
                    durationDays: 1,
                  },
                ],
                playerText: 'Place a one-day exclosure in one hex.',
              },
              {
                id: 'intervention.biological.no-intervention',
                role: 'BIOLOGICAL',
                target: 'WORLD',
                capacityCost: 0,
                parameters: [],
                validationRule: { kind: 'ALWAYS' },
                modelEffects: [],
                playerText: 'Leave biological conditions unchanged today.',
              },
            ],
            constraints: [],
            outcomeRules: [
              {
                id: 'outcome-rule.study01.inconclusive',
                outcome: 'INCONCLUSIVE',
                terminal: true,
                priority: 100,
                when: { kind: 'ALWAYS' },
                reasonIds: ['reason.study01.period-complete'],
              },
            ],
            observationTemplateIds: [
              'observation.study01.water-cell',
              'observation.study01.day',
              'observation.study01.guild-trend',
              'observation.study01.water-average',
            ],
            evidenceRuleIds: ['evidence-rule.study01.water-guild'],
          },
        },
      ],
      observations: [
        {
          file: 'content/observations/guild-trend.json',
          value: {
            id: 'observation.study01.guild-trend',
            role: 'BIOLOGICAL',
            trigger: {
              kind: 'COMPARE',
              operator: 'GT',
              left: {
                kind: 'POPULATION',
                contentId: 'organism.jp-paddy.chironomid-proxy',
              },
              right: {
                kind: 'CONSTANT',
                quantity: { value: 0, unit: 'population_milli' },
              },
            },
            salience: 500,
            cooldownDays: 1,
            signalId: 'signal.study01.guild-trend',
            presentation: {
              qualitativeText: '水田摇蚊功能群的活动正在变化。',
              trend: 'RISING',
              precision: 'QUALITATIVE',
            },
            publicClaimIds: ['claim.science.midge-paddy-functional-group'],
          },
        },
        {
          file: 'content/observations/day.json',
          value: {
            id: 'observation.study01.day',
            role: 'ENVIRONMENTAL',
            trigger: {
              kind: 'COMPARE',
              operator: 'GTE',
              left: { kind: 'DAY' },
              right: { kind: 'CONSTANT', quantity: { value: 2, unit: 'day' } },
            },
            salience: 100,
            cooldownDays: 1,
            signalId: 'signal.study01.day',
            presentation: {
              qualitativeText: '观察期正在推进。',
              trend: 'RISING',
              precision: 'MEASURED',
            },
            publicClaimIds: ['claim.science.midge-paddy-functional-group'],
          },
        },
        {
          file: 'content/observations/water-average.json',
          value: {
            id: 'observation.study01.water-average',
            role: 'ENVIRONMENTAL',
            trigger: {
              kind: 'COMPARE',
              operator: 'GT',
              left: {
                kind: 'ENVIRONMENT',
                variableId: 'environment.study01.water',
                scope: 'WORLD_AVERAGE',
              },
              right: { kind: 'CONSTANT', quantity: { value: 0, unit: 'ratio' } },
            },
            salience: 200,
            cooldownDays: 1,
            signalId: 'signal.study01.water-average',
            presentation: {
              qualitativeText: '水田平均水位高于最低值。',
              trend: 'STABLE',
              precision: 'BANDED',
            },
            publicClaimIds: ['claim.science.midge-paddy-functional-group'],
          },
        },
        {
          file: 'content/observations/water-cell.json',
          value: {
            id: 'observation.study01.water-cell',
            role: 'ENVIRONMENTAL',
            trigger: {
              kind: 'COMPARE',
              operator: 'GT',
              left: {
                kind: 'ENVIRONMENT',
                variableId: 'environment.study01.water',
                scope: 'TARGET_CELL',
              },
              right: { kind: 'CONSTANT', quantity: { value: 0, unit: 'ratio' } },
            },
            salience: 300,
            cooldownDays: 1,
            signalId: 'signal.study01.water-cell',
            presentation: {
              qualitativeText: '该样方有可观测水位。',
              trend: 'STABLE',
              precision: 'BANDED',
            },
            publicClaimIds: ['claim.science.midge-paddy-functional-group'],
          },
        },
      ],
      evidenceRules: [
        {
          file: 'content/evidence/water-guild.json',
          value: {
            id: 'evidence-rule.study01.water-guild',
            hypothesisTag: 'water-supports-guild',
            signalIds: ['signal.study01.guild-trend'],
            abstractionIds: ['abstraction.study01.water-guild'],
            outcome: 'SUPPORTED',
            minimumIndependentSignals: 1,
          },
        },
      ],
      abstractions: [
        {
          file: 'content/abstractions/water-guild.json',
          value: {
            id: 'abstraction.study01.water-guild',
            evidenceClaimIds: [
              'claim.science.midge-paddy-functional-group',
              'claim.science.model-chironomid-spider-subsidy',
            ],
            evidence: 'Field evidence supports a paddy chironomid functional group.',
            model: 'Retained water increases a modeled guild population.',
            abstraction: 'Daily fixed-point changes compress continuous emergence.',
            confidence: 'MEDIUM',
            parameterClass: 'GAMEPLAY_ONLY',
          },
        },
      ],
    },
  };
}

function mutableSourceValue(
  input: GameContentCompilerInput,
  kind: keyof GameContentCompilerInput['sources'],
  index = 0,
): Record<string, unknown> {
  const sources = input.sources[kind];
  const source = Array.isArray(sources) ? sources[index] : sources;
  if (source === undefined) throw new Error(`Missing fixture source ${kind}[${index}].`);
  return source.value as Record<string, unknown>;
}

function expectFailureCode(input: GameContentCompilerInput, code: ContentDiagnosticCode): void {
  const result = compileGameContent(input);
  expect(result.success).toBe(false);
  if (result.success) return;
  expect(result.diagnostics.some((diagnostic) => diagnostic.code === code)).toBe(true);
}

function mutableIntervention(input: GameContentCompilerInput, id: string): Record<string, unknown> {
  const study = mutableSourceValue(input, 'studies');
  const interventions = study.interventions as Record<string, unknown>[];
  const intervention = interventions.find((candidate) => candidate.id === id);
  if (intervention === undefined) throw new Error(`Missing fixture intervention ${id}.`);
  return intervention;
}

describe('game content compiler', () => {
  it('produces identical canonical UTF-8 bytes and hash for semantically identical input', () => {
    const first = compileGameContent(compilerFixture());
    const original = compilerFixture();
    const reordered: GameContentCompilerInput = {
      ...original,
      generatedAt: '2026-08-14T12:00:00.000Z',
      sources: {
        ...original.sources,
        entities: [...original.sources.entities].reverse(),
        observations: [...original.sources.observations].reverse(),
      },
    };
    const second = compileGameContent(reordered);

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    if (!first.success || !second.success) return;
    expect(first.canonicalBytes).toEqual(second.canonicalBytes);
    expect(first.contentHash).toBe(second.contentHash);
    expect(first.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.bundle.manifest.contentHash).toBe(first.contentHash);
    expect(JSON.stringify(first.bundle.runtime)).not.toContain('intervention-type.');
    expect(JSON.stringify(first.bundle.player)).not.toContain('intervention-type.');
    for (const id of [
      'intervention.environment.no-intervention',
      'intervention.biological.no-intervention',
    ]) {
      expect(
        first.bundle.runtime.studies['study.jp-paddy.living-paddy']?.interventions.find(
          (intervention) => intervention.id === id,
        ),
      ).toMatchObject({
        id,
        target: 'WORLD',
        capacityCost: 0,
        parameters: [],
        validationRule: { kind: 'ALWAYS' },
        modelEffects: [],
      });
    }
    const simulationContent =
      first.bundle.runtime.studies['study.jp-paddy.living-paddy']?.simulationContent;
    expect(simulationContent?.contentHash).toBe(first.contentHash);
    expect(simulationContent?.observations).toEqual([
      {
        observationId: 'observation.study01.day',
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.day',
        trigger: {
          kind: 'COMPARE',
          operator: 'GTE',
          left: { kind: 'DAY' },
          right: {
            kind: 'CONSTANT',
            quantity: { value: 2_000, scale: 1_000, unit: 'day' },
          },
        },
        cooldownDays: 1,
      },
      {
        observationId: 'observation.study01.guild-trend',
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.guild-trend',
        trigger: {
          kind: 'COMPARE',
          operator: 'GT',
          left: {
            kind: 'POPULATION',
            contentId: 'organism.jp-paddy.chironomid-proxy',
          },
          right: {
            kind: 'CONSTANT',
            quantity: { value: 0, scale: 1_000, unit: 'population_milli' },
          },
        },
        cooldownDays: 1,
      },
      {
        observationId: 'observation.study01.water-average',
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.water-average',
        trigger: {
          kind: 'COMPARE',
          operator: 'GT',
          left: {
            kind: 'ENVIRONMENT',
            variableId: 'environment.study01.water',
            scope: 'WORLD_AVERAGE',
          },
          right: {
            kind: 'CONSTANT',
            quantity: { value: 0, scale: 1_000, unit: 'ratio' },
          },
        },
        cooldownDays: 1,
      },
      {
        observationId: 'observation.study01.water-cell',
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.water-cell',
        trigger: {
          kind: 'COMPARE',
          operator: 'GT',
          left: {
            kind: 'ENVIRONMENT',
            variableId: 'environment.study01.water',
            scope: 'EACH_CELL',
          },
          right: {
            kind: 'CONSTANT',
            quantity: { value: 0, scale: 1_000, unit: 'ratio' },
          },
        },
        cooldownDays: 1,
      },
    ]);
    expect(JSON.stringify(simulationContent?.observations)).not.toMatch(
      /presentation|salience|publicClaimIds/,
    );
    expect(
      simulationContent?.interventions.find(
        ({ interventionTypeId }) => interventionTypeId === 'intervention.biological.place-refuge',
      ),
    ).toEqual({
      interventionTypeId: 'intervention.biological.place-refuge',
      target: 'CELL',
      parameters: [],
      effects: [
        {
          kind: 'PLACE_REFUGE',
          beneficiaryContentIds: ['organism.jp-paddy.chironomid-proxy'],
          suitabilityBonus: { value: 700, scale: 1_000, unit: 'ratio' },
          durationDays: 2,
        },
      ],
    });
    expect(
      simulationContent?.interventions.find(
        ({ interventionTypeId }) =>
          interventionTypeId === 'intervention.environment.irrigate-patch',
      )?.parameters,
    ).toEqual([
      {
        parameterId: 'parameter.study01.water-delta',
        minimum: 50,
        maximum: 200,
        step: 50,
      },
    ]);

    const runtimeStudy = first.bundle.runtime.studies['study.jp-paddy.living-paddy'];
    if (runtimeStudy === undefined) throw new Error('Missing compiled Study.');
    expect(runtimeStudy.evidenceRules).toEqual([
      {
        id: 'evidence-rule.study01.water-guild',
        hypothesisTag: 'water-supports-guild',
        signalIds: ['signal.study01.guild-trend'],
        abstractionIds: ['abstraction.study01.water-guild'],
        outcome: 'SUPPORTED',
        minimumIndependentSignals: 1,
      },
    ]);
    const state = createSimulation(
      runtimeStudy.simulationContent,
      runtimeStudy.initialWorld,
      '0123456789abcdef0123456789abcdef',
    );
    const resolved = resolveDay(state, [
      {
        seatId: 'SEAT_A',
        interventionId: 'intervention.fixture.relocate',
        interventionTypeId: 'intervention.biological.relocate-cluster',
        targetGroupId: 'group.study01.chironomid',
        destinationCellId: 'cell.study01.c2-r0',
        parameters: [],
      },
    ]);
    const firstCandidates = resolved.events.filter(
      (event) => event.kind === 'OBSERVATION_CANDIDATE',
    );
    expect(firstCandidates).toHaveLength(52);
    expect(
      firstCandidates.find(({ payload }) => payload.signalId === 'signal.study01.day'),
    ).toEqual(
      expect.objectContaining({
        payload: { role: 'ENVIRONMENTAL', signalId: 'signal.study01.day' },
      }),
    );
    expect(
      firstCandidates.find(({ payload }) => payload.signalId === 'signal.study01.guild-trend'),
    ).toEqual(
      expect.objectContaining({
        payload: {
          role: 'BIOLOGICAL',
          signalId: 'signal.study01.guild-trend',
          subjectId: 'organism.jp-paddy.chironomid-proxy',
        },
      }),
    );
    expect(
      firstCandidates.find(({ payload }) => payload.signalId === 'signal.study01.water-average'),
    ).toEqual(
      expect.objectContaining({
        payload: {
          role: 'ENVIRONMENTAL',
          signalId: 'signal.study01.water-average',
          subjectId: 'environment.study01.water',
        },
      }),
    );
    const cellCandidates = firstCandidates.filter(
      ({ payload }) => payload.signalId === 'signal.study01.water-cell',
    );
    expect(cellCandidates).toHaveLength(49);
    expect(cellCandidates[0]).toEqual(
      expect.objectContaining({
        payload: {
          role: 'ENVIRONMENTAL',
          signalId: 'signal.study01.water-cell',
          subjectId: 'environment.study01.water',
          cellId: 'cell.study01.c0-r0',
        },
      }),
    );
    const dayTwo = resolveDay(resolved.state, []);
    expect(dayTwo.events.filter((event) => event.kind === 'OBSERVATION_CANDIDATE')).toHaveLength(0);
    const dayThree = resolveDay(dayTwo.state, []);
    expect(dayThree.events.filter((event) => event.kind === 'OBSERVATION_CANDIDATE')).toHaveLength(
      52,
    );
    expect(
      resolved.state.populations.find(({ groupId }) => groupId === 'group.study01.chironomid')
        ?.cellId,
    ).toBe('cell.study01.c2-r0');
  });

  it('rejects author-written scientific names and script-shaped expressions', () => {
    const entity = mutableSourceValue(compilerFixture(), 'entities');
    entity.scientificName = 'Author supplied name';
    expect(playableEntityDefinitionSchema.safeParse(entity).success).toBe(false);

    const input = compilerFixture();
    const interaction = mutableSourceValue(input, 'interactions');
    const rule = interaction.rule as Record<string, unknown>;
    rule.trigger = 'population > 0';
    expectFailureCode(input, 'SCHEMA_INVALID');
  });

  it('sorts evidence rule abstraction IDs in runtime output', () => {
    const input = compilerFixture();
    const abstraction = input.sources.abstractions[0];
    const interaction = input.sources.interactions[0];
    if (abstraction === undefined || interaction === undefined) {
      throw new Error('Missing traceable abstraction fixture sources.');
    }
    (input.sources.abstractions as AuthoredContentSource[]).push({
      file: 'content/abstractions/secondary.json',
      value: {
        ...(structuredClone(abstraction.value) as Record<string, unknown>),
        id: 'abstraction.study01.secondary',
      },
    });
    (input.sources.interactions as AuthoredContentSource[]).push({
      file: 'content/interactions/secondary.json',
      value: {
        ...(structuredClone(interaction.value) as Record<string, unknown>),
        id: 'interaction.study01.secondary',
        abstractionId: 'abstraction.study01.secondary',
      },
    });
    mutableSourceValue(input, 'evidenceRules').abstractionIds = [
      'abstraction.study01.water-guild',
      'abstraction.study01.secondary',
    ];

    const result = compileGameContent(input);
    if (!result.success) throw new Error(JSON.stringify(result.diagnostics));
    expect(
      result.bundle.runtime.studies['study.jp-paddy.living-paddy']?.evidenceRules[0]
        ?.abstractionIds,
    ).toEqual(['abstraction.study01.secondary', 'abstraction.study01.water-guild']);
  });

  it.each([
    {
      name: 'duplicate canonical content ID',
      code: 'DUPLICATE_ID' as const,
      mutate(input: GameContentCompilerInput) {
        const second = mutableSourceValue(input, 'entities', 1);
        second.contentId = 'organism.jp-paddy.rice';
        second.rosterSlotId = 'slot.jp-paddy.rice';
      },
    },
    {
      name: 'intervention role and ID scope mismatch',
      code: 'REFERENCE_KIND_MISMATCH' as const,
      mutate(input: GameContentCompilerInput) {
        const study = mutableSourceValue(input, 'studies');
        const interventions = study.interventions as Record<string, unknown>[];
        interventions[0]!.id = 'intervention.biological.place-refuge';
      },
    },
    {
      name: 'obsolete intervention-type prefix',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const study = mutableSourceValue(input, 'studies');
        const interventions = study.interventions as Record<string, unknown>[];
        interventions[0]!.id = 'intervention-type.study01.retain-water';
      },
    },
    {
      name: 'non-no-op intervention with zero capacity cost',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.environment.irrigate-patch').capacityCost = 0;
      },
    },
    {
      name: 'non-no-op intervention without model effects',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.environment.irrigate-patch').modelEffects = [];
      },
    },
    {
      name: 'no-intervention with a capacity cost',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.environment.no-intervention').capacityCost = 1;
      },
    },
    {
      name: 'no-intervention with a model effect',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.biological.no-intervention').modelEffects = [
          {
            kind: 'CHANGE_POPULATION',
            contentId: 'organism.jp-paddy.chironomid-proxy',
            target: 'ALL_GROUPS',
            delta: { value: 0.1, unit: 'population_milli' },
          },
        ];
      },
    },
    {
      name: 'structural effect on an unrelated intervention',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.environment.irrigate-patch').modelEffects = [
          { kind: 'RELOCATE_GROUP' },
        ];
      },
    },
    {
      name: 'relocation with the wrong target',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.biological.relocate-cluster').target = 'HEX';
      },
    },
    {
      name: 'relocation with an authored numeric parameter',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.biological.relocate-cluster').parameters = [
          {
            id: 'parameter.study01.relocation-distance',
            label: 'Distance',
            minimum: { value: 1, unit: 'day' },
            maximum: { value: 1, unit: 'day' },
            step: { value: 1, unit: 'day' },
          },
        ];
      },
    },
    {
      name: 'refuge with the wrong structural effect',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableIntervention(input, 'intervention.biological.place-refuge').modelEffects = [
          {
            kind: 'PLACE_EXCLOSURE',
            excludedContentIds: ['organism.jp-paddy.chironomid-proxy'],
            durationDays: 1,
          },
        ];
      },
    },
    {
      name: 'refuge with a missing roster content reference',
      code: 'REFERENCE_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        const intervention = mutableIntervention(input, 'intervention.biological.place-refuge');
        const effects = intervention.modelEffects as Record<string, unknown>[];
        effects[0]!.beneficiaryContentIds = ['organism.jp-paddy.missing'];
      },
    },
    {
      name: 'refuge with a non-ratio suitability bonus',
      code: 'UNIT_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const intervention = mutableIntervention(input, 'intervention.biological.place-refuge');
        const effects = intervention.modelEffects as Record<string, unknown>[];
        effects[0]!.suitabilityBonus = { value: 0.7, unit: 'mm' };
      },
    },
    {
      name: 'refuge with zero suitability bonus',
      code: 'UNIT_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const intervention = mutableIntervention(input, 'intervention.biological.place-refuge');
        const effects = intervention.modelEffects as Record<string, unknown>[];
        effects[0]!.suitabilityBonus = { value: 0, unit: 'ratio' };
      },
    },
    {
      name: 'refuge duration below its range',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const intervention = mutableIntervention(input, 'intervention.biological.place-refuge');
        const effects = intervention.modelEffects as Record<string, unknown>[];
        effects[0]!.durationDays = 0;
      },
    },
    {
      name: 'exclosure duration reaches the observation period',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const intervention = mutableIntervention(
          input,
          'intervention.biological.temporary-exclosure',
        );
        const effects = intervention.modelEffects as Record<string, unknown>[];
        effects[0]!.durationDays = 4;
      },
    },
    {
      name: 'missing reference',
      code: 'REFERENCE_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'interactions').targetContentId = 'organism.jp-paddy.missing';
      },
    },
    {
      name: 'entity/science rank mismatch',
      code: 'REFERENCE_KIND_MISMATCH' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'entities').entityKind = 'functional_group';
      },
    },
    {
      name: 'recorded Gate rejects a playable subject',
      code: 'GATE_NOT_APPROVED' as const,
      mutate(input: GameContentCompilerInput) {
        const science = input.scienceData as ScienceDataDocuments;
        const gate = science.taxonomy.taxa[0]!.scienceGate;
        gate.gateStatus = 'REJECTED';
        gate.taxonomy = 'REJECTED';
        gate.playerVisibility = 'HIDDEN';
      },
    },
    {
      name: 'HOLD proxy without content allowlist',
      code: 'HOLD_PROXY_POLICY_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        delete mutableSourceValue(input, 'entities', 1).proxyUsage;
      },
    },
    {
      name: 'HOLD proxy exposes a species-owned claim',
      code: 'PLAYER_VISIBILITY_VIOLATION' as const,
      mutate(input: GameContentCompilerInput) {
        const entity = mutableSourceValue(input, 'entities', 1);
        const science = entity.science as Record<string, unknown>;
        science.playerFacts = [
          {
            text: 'Unsafe species fact.',
            claimIds: ['claim.science.rice-paddy-habitat'],
          },
        ];
      },
    },
    {
      name: 'HOLD proxy player text names the held species',
      code: 'PLAYER_VISIBILITY_VIOLATION' as const,
      mutate(input: GameContentCompilerInput) {
        const entity = mutableSourceValue(input, 'entities', 1);
        const science = entity.science as Record<string, unknown>;
        science.playerFacts = [
          {
            text: 'This proxy is Chironomus kiiensis.',
            claimIds: ['claim.science.midge-paddy-functional-group'],
          },
        ];
      },
    },
    {
      name: 'LOW claim in player content',
      code: 'LOW_CONFIDENCE_PUBLIC_CLAIM' as const,
      mutate(input: GameContentCompilerInput) {
        const science = input.scienceData as ScienceDataDocuments;
        const claim = science.claims.claims.find(
          (candidate) => candidate.id === 'claim.science.midge-paddy-functional-group',
        )!;
        claim.confidence = 'LOW';
      },
    },
    {
      name: 'observation population outside its Study roster',
      code: 'REFERENCE_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        const entity = input.sources.entities[0];
        if (entity === undefined) throw new Error('Missing entity fixture.');
        (input.sources.entities as AuthoredContentSource[]).push({
          file: 'content/entities/unused.json',
          value: {
            ...(structuredClone(entity.value) as Record<string, unknown>),
            contentId: 'organism.jp-paddy.unused',
            rosterSlotId: 'slot.jp-paddy.unused',
          },
        });
        const observation = mutableSourceValue(input, 'observations');
        const trigger = observation.trigger as Record<string, unknown>;
        const left = trigger.left as Record<string, unknown>;
        left.contentId = 'organism.jp-paddy.unused';
      },
    },
    {
      name: 'observation environment missing from its Study',
      code: 'REFERENCE_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        const observation = mutableSourceValue(input, 'observations', 3);
        const trigger = observation.trigger as Record<string, unknown>;
        const left = trigger.left as Record<string, unknown>;
        left.variableId = 'environment.study01.missing';
      },
    },
    {
      name: 'observation constant with a non-core probability unit',
      code: 'UNIT_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const observation = mutableSourceValue(input, 'observations', 1);
        const trigger = observation.trigger as Record<string, unknown>;
        const right = trigger.right as Record<string, unknown>;
        right.quantity = { value: 0.5, unit: 'probability' };
      },
    },
    {
      name: 'Study with a missing observation template',
      code: 'REFERENCE_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        const study = mutableSourceValue(input, 'studies');
        const observationTemplateIds = study.observationTemplateIds as string[];
        study.observationTemplateIds = [...observationTemplateIds, 'observation.study01.missing'];
      },
    },
    {
      name: 'evidence rule without abstraction IDs',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        delete mutableSourceValue(input, 'evidenceRules').abstractionIds;
      },
    },
    {
      name: 'evidence rule with an empty abstraction list',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'evidenceRules').abstractionIds = [];
      },
    },
    {
      name: 'evidence rule with duplicate abstractions',
      code: 'SCHEMA_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'evidenceRules').abstractionIds = [
          'abstraction.study01.water-guild',
          'abstraction.study01.water-guild',
        ];
      },
    },
    {
      name: 'evidence rule with a missing abstraction',
      code: 'REFERENCE_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'evidenceRules').abstractionIds = ['abstraction.study01.missing'];
      },
    },
    {
      name: 'evidence rule abstraction unused by its Study roster interactions',
      code: 'REFERENCE_KIND_MISMATCH' as const,
      mutate(input: GameContentCompilerInput) {
        const abstraction = input.sources.abstractions[0];
        if (abstraction === undefined) throw new Error('Missing abstraction fixture.');
        (input.sources.abstractions as AuthoredContentSource[]).push({
          file: 'content/abstractions/unused.json',
          value: {
            ...(structuredClone(abstraction.value) as Record<string, unknown>),
            id: 'abstraction.study01.unused',
          },
        });
        mutableSourceValue(input, 'evidenceRules').abstractionIds = ['abstraction.study01.unused'];
      },
    },
    {
      name: 'evidence rule abstraction without a claim trace to its signal observations',
      code: 'REFERENCE_KIND_MISMATCH' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'observations').publicClaimIds = [
          'claim.science.rice-paddy-habitat',
        ];
      },
    },
    {
      name: 'interaction without abstraction',
      code: 'ABSTRACTION_MISSING' as const,
      mutate(input: GameContentCompilerInput) {
        mutableSourceValue(input, 'interactions').abstractionId = 'abstraction.study01.missing';
      },
    },
    {
      name: 'unrepresentable authored unit',
      code: 'UNIT_INVALID' as const,
      mutate(input: GameContentCompilerInput) {
        const entity = mutableSourceValue(input, 'entities');
        const gameplay = entity.gameplay as Record<string, unknown>;
        const parameters = gameplay.parameters as Record<string, Record<string, unknown>>;
        const growth = parameters.growth!;
        growth.quantity = { value: 0.0001, unit: 'ratio' };
      },
    },
    {
      name: 'ambiguous duplicate source path',
      code: 'NON_DETERMINISTIC_ORDER' as const,
      mutate(input: GameContentCompilerInput) {
        const second = input.sources.entities[1];
        if (second === undefined) throw new Error('Missing second entity.');
        Object.assign(second, { file: input.sources.entities[0]!.file });
      },
    },
  ])('reports $name', ({ mutate, code }) => {
    const input = compilerFixture();
    mutate(input);
    expectFailureCode(input, code);
  });

  it('sorts multi-error diagnostics stably by file, path and code', () => {
    const input = compilerFixture();
    mutableSourceValue(input, 'interactions').targetContentId = 'organism.jp-paddy.missing';
    mutableSourceValue(input, 'interactions').abstractionId = 'abstraction.study01.missing';
    const first = compileGameContent(input);
    const second = compileGameContent(structuredClone(input));
    if (first.success || second.success) throw new Error('Expected invalid fixtures.');

    expect(first.diagnostics).toEqual(second.diagnostics);
    expect(
      first.diagnostics.map(({ file, jsonPath, code }) => `${file}|${jsonPath}|${code}`),
    ).toEqual([
      'content/evidence/water-guild.json|$.abstractionIds[0]|REFERENCE_KIND_MISMATCH',
      'content/interactions/water-guild.json|$.abstractionId|ABSTRACTION_MISSING',
      'content/interactions/water-guild.json|$.evidenceClaimIds[0]|REFERENCE_KIND_MISMATCH',
      'content/interactions/water-guild.json|$.targetContentId|REFERENCE_MISSING',
    ]);
  });

  it('goldens the structurally cropped HOLD proxy player projection', () => {
    const input = compilerFixture();
    const science = input.scienceData as ScienceDataDocuments;
    const heldCandidate = science.taxonomy.taxa.find(
      (taxon) => taxon.id === 'taxon.jp.chironomus-kiiensis',
    )!;
    const result = compileGameContent(input);
    if (!result.success) throw new Error(JSON.stringify(result.diagnostics));

    const proxy = result.bundle.player.organisms['organism.jp-paddy.chironomid-proxy'];
    expect(proxy).toEqual({
      contentId: 'organism.jp-paddy.chironomid-proxy',
      rosterSlotId: 'slot.jp-paddy.chironomid',
      entityKind: 'functional_group',
      commonName: '水田摇蚊功能群',
      facts: [
        {
          text: '水田摇蚊功能群会响应水田保水状态。',
          claimIds: ['claim.science.midge-paddy-functional-group'],
          sourceIds: ['source.ref.ikeshoji-et-al-1980'],
        },
      ],
      sourceIds: ['source.ref.ikeshoji-et-al-1980'],
    });
    const encodedPlayer = JSON.stringify(result.bundle.player);
    expect(proxy).not.toHaveProperty('scientificName');
    expect(encodedPlayer).not.toContain('scienceSubjectId');
    expect(encodedPlayer).not.toContain('taxon.jp-paddy.chironomid-guild');
    expect(encodedPlayer).not.toContain('taxon.jp.chironomus-kiiensis');
    expect(encodedPlayer).not.toContain(heldCandidate.acceptedScientificName);
    for (const commonName of Object.values(heldCandidate.commonNames)) {
      expect(encodedPlayer).not.toContain(commonName);
    }
    expect(encodedPlayer).not.toContain('claim.science.model-chironomid-spider-subsidy');
  });
});
