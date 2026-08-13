import {
  study01ScienceData,
  validateScienceDataForRuntimeCompilation,
} from '@terrarium/science-data';
import {
  createSimulation,
  hashSimulationState,
  resolveDay,
  type AcceptedIntervention,
  type DomainEvent,
} from '@terrarium/simulation-core';
import { describe, expect, it } from 'vitest';

import { STUDY_01_INTERVENTION_TYPE_IDS } from '../types.js';
import {
  compileStudy01ForVerification,
  study01ContentBundle,
  study01ContentHash,
  study01InitialWorld,
  study01RuntimeStudy,
} from '../vertical-slice.js';

const SEED = '0123456789abcdef0123456789abcdef';
const EXPECTED_CONTENT_HASH = 'd552b7047735d6f1b63a373918fc278a0a42bf140f61d433d0ac66c2ca486365';
const EXPECTED_SCENARIO_STATE_HASH =
  'ae1430bc7a4b3929aaf17218d5a194e51669aa210fb0d8b89563f02c75aa18b9';

const scenario: readonly (readonly AcceptedIntervention[])[] = [
  [
    {
      seatId: 'SEAT_A',
      interventionId: 'intervention.study01.environment-day1',
      interventionTypeId: 'intervention.environment.irrigate-patch',
      targetCellId: 'cell.study01.c1-r4',
      parameters: [],
    },
    {
      seatId: 'SEAT_B',
      interventionId: 'intervention.study01.biological-day1',
      interventionTypeId: 'intervention.biological.place-refuge',
      targetCellId: 'cell.study01.c3-r4',
      parameters: [],
    },
  ],
  [
    {
      seatId: 'SEAT_A',
      interventionId: 'intervention.study01.environment-day2',
      interventionTypeId: 'intervention.environment.drain-patch',
      targetCellId: 'cell.study01.c5-r2',
      parameters: [],
    },
    {
      seatId: 'SEAT_B',
      interventionId: 'intervention.study01.biological-day2',
      interventionTypeId: 'intervention.biological.relocate-cluster',
      targetGroupId: 'group.study01.leafhopper',
      destinationCellId: 'cell.study01.c2-r3',
      parameters: [],
    },
  ],
  [
    {
      seatId: 'SEAT_A',
      interventionId: 'intervention.study01.environment-day3',
      interventionTypeId: 'intervention.environment.no-intervention',
      parameters: [],
    },
    {
      seatId: 'SEAT_B',
      interventionId: 'intervention.study01.biological-day3',
      interventionTypeId: 'intervention.biological.temporary-exclosure',
      targetCellId: 'cell.study01.c1-r4',
      parameters: [],
    },
  ],
];

function runScenario() {
  let state = createSimulation(study01RuntimeStudy.simulationContent, study01InitialWorld, SEED);
  const events: DomainEvent[] = [];
  const eventKinds: string[] = [];
  for (const interventions of scenario) {
    const result = resolveDay(state, interventions);
    state = result.state;
    events.push(...result.events);
    eventKinds.push(...result.events.map(({ kind }) => kind));
  }
  return { state, events, eventKinds, stateHash: hashSimulationState(state) };
}

describe('Study 01 vertical slice content', () => {
  it('exports a frozen, machine-valid science dataset and compiled content bundle', () => {
    const scienceResult = validateScienceDataForRuntimeCompilation(study01ScienceData);
    expect(scienceResult.machineValid).toBe(true);
    expect(Object.isFrozen(study01ScienceData)).toBe(true);
    expect(Object.isFrozen(study01ScienceData.taxonomy.taxa)).toBe(true);

    expect(Object.isFrozen(study01ContentBundle)).toBe(true);
    expect(Object.isFrozen(study01ContentBundle.player.organisms)).toBe(true);
    expect(study01ContentHash).toBe(EXPECTED_CONTENT_HASH);

    const repeated = compileStudy01ForVerification('2026-08-14T00:00:00.000Z');
    const repeatedAgain = compileStudy01ForVerification('2026-08-15T00:00:00.000Z');
    expect(repeated.success).toBe(true);
    expect(repeatedAgain.success).toBe(true);
    if (!repeated.success || !repeatedAgain.success) return;
    expect(repeated.contentHash).toBe(study01ContentHash);
    expect(repeatedAgain.contentHash).toBe(repeated.contentHash);
    expect(repeatedAgain.canonicalText).toBe(repeated.canonicalText);
  });

  it('contains the complete four-day Study contract and only the frozen intervention IDs', () => {
    expect(study01RuntimeStudy.initialWorld.cells).toHaveLength(49);
    expect(study01RuntimeStudy.initialWorld.populations).toHaveLength(5);
    expect(study01RuntimeStudy.simulationContent.environmentVariables).toHaveLength(4);
    expect(
      study01RuntimeStudy.initialWorld.cells.every(({ environment }) => environment.length === 4),
    ).toBe(true);
    expect(study01ContentBundle.manifest).toMatchObject({
      observationDays: 4,
      advanceCount: 3,
      interventionCapacityPerRolePerDay: 2,
    });
    expect(study01RuntimeStudy.interventions.map(({ id }) => id).sort()).toEqual(
      [...STUDY_01_INTERVENTION_TYPE_IDS].sort(),
    );
    expect(
      study01RuntimeStudy.observationTemplates.filter(({ role }) => role === 'ENVIRONMENTAL'),
    ).toHaveLength(4);
    expect(
      study01RuntimeStudy.observationTemplates.filter(({ role }) => role === 'BIOLOGICAL'),
    ).toHaveLength(4);
    expect(study01RuntimeStudy.simulationContent.observations).toHaveLength(8);
    expect(
      new Set(
        study01RuntimeStudy.simulationContent.observations.map(
          ({ observationId }) => observationId,
        ),
      ),
    ).toEqual(new Set(study01RuntimeStudy.observationTemplates.map(({ id }) => id)));
    expect(new Set(study01RuntimeStudy.outcomeRules.map(({ outcome }) => outcome))).toEqual(
      new Set(['STABLE', 'RECOVERING', 'DECLINING', 'COLLAPSED', 'INCONCLUSIVE']),
    );
  });

  it('keeps the HOLD proxy at functional-group visibility in the player projection', () => {
    const proxy = study01ContentBundle.player.organisms['organism.jp-paddy.chironomid-proxy'];
    expect(proxy).toMatchObject({
      contentId: 'organism.jp-paddy.chironomid-proxy',
      entityKind: 'functional_group',
      commonName: '水田摇蚊功能群',
    });
    expect(proxy).not.toHaveProperty('scientificName');

    const playerBytes = JSON.stringify(study01ContentBundle.player);
    const heldScientificName = ['Chironomus', 'kiiensis'].join(' ');
    const heldTaxonId = ['taxon.jp', ['chironomus', 'kiiensis'].join('-')].join('.');
    const heldHistoricalClaimId = ['claim.science.midge', 'kanto-historical-record'].join('-');
    expect(playerBytes).not.toContain(heldScientificName);
    expect(playerBytes).not.toContain(heldTaxonId);
    expect(playerBytes).not.toContain(heldHistoricalClaimId);
  });

  it('retains the reviewed causal rules in runtime content without claiming core executes them', () => {
    const interactions = new Map(
      study01ContentBundle.runtime.interactions.map((interaction) => [interaction.id, interaction]),
    );
    expect(interactions.get('interaction.study01.water-supports-rice')?.rule.trigger).toMatchObject(
      {
        kind: 'COMPARE',
        left: { kind: 'ENVIRONMENT', variableId: 'environment.study01.water' },
      },
    );
    expect(
      interactions.get('interaction.study01.water-supports-chironomid-guild')?.rule.trigger,
    ).toMatchObject({
      kind: 'COMPARE',
      left: { kind: 'ENVIRONMENT', variableId: 'environment.study01.water' },
    });
    expect(interactions.get('interaction.study01.water-supports-frog')?.rule.trigger).toMatchObject(
      {
        kind: 'COMPARE',
        left: { kind: 'ENVIRONMENT', variableId: 'environment.study01.water' },
      },
    );
    expect(interactions.get('interaction.study01.leafhopper-feeds-rice')?.kind).toBe('CONSUMPTION');
    expect(interactions.get('interaction.study01.spider-predates-leafhopper')?.kind).toBe(
      'PREDATION',
    );
    expect(interactions.get('interaction.study01.spider-predates-chironomid-guild')?.kind).toBe(
      'PREDATION',
    );

    for (const interaction of interactions.values()) {
      expect(interaction.evidenceClaimIds.length).toBeGreaterThan(0);
      expect(study01ContentBundle.runtime.abstractions[interaction.abstractionId]).toBeDefined();
    }
    const signalIds = new Set(
      study01RuntimeStudy.observationTemplates.map(({ signalId }) => signalId),
    );
    for (const rule of study01RuntimeStudy.evidenceRules) {
      expect(rule.signalIds.length).toBeGreaterThanOrEqual(2);
      expect(rule.signalIds.every((signalId) => signalIds.has(signalId))).toBe(true);
    }
    expect(
      Object.fromEntries(
        study01RuntimeStudy.evidenceRules.map(({ id, abstractionIds }) => [id, abstractionIds]),
      ),
    ).toEqual({
      'evidence-rule.study01.frog-water': ['abstraction.study01.frog-water'],
      'evidence-rule.study01.rice-pressure': [
        'abstraction.study01.rice-leafhopper',
        'abstraction.study01.rice-water',
      ],
      'evidence-rule.study01.spider-prey-context': ['abstraction.study01.spider-prey'],
      'evidence-rule.study01.water-guild': ['abstraction.study01.guild-water-subsidy'],
    });
  });

  it('runs the three-advance deterministic shell scenario with structural interventions', () => {
    const first = runScenario();
    const second = runScenario();

    expect(second).toEqual(first);
    expect(first.state.day).toBe(4);
    expect(first.state.studyEvaluation).toMatchObject({ terminal: true, outcome: 'INCONCLUSIVE' });
    expect(
      first.state.populations.find(({ groupId }) => groupId === 'group.study01.leafhopper'),
    ).toHaveProperty('cellId', 'cell.study01.c2-r3');
    expect(first.eventKinds).toEqual(
      expect.arrayContaining([
        'REFUGE_PLACED',
        'ORGANISM_MOVED',
        'EXCLOSURE_PLACED',
        'ENVIRONMENT_CHANGED',
        'REPRODUCTION_OCCURRED',
        'MORTALITY_OCCURRED',
      ]),
    );
    expect(first.eventKinds).toHaveLength(55);
    expect(
      first.events
        .filter(
          (event): event is Extract<DomainEvent, { kind: 'OBSERVATION_CANDIDATE' }> =>
            event.kind === 'OBSERVATION_CANDIDATE',
        )
        .map(({ day, payload: { role, signalId, subjectId } }) => ({
          day,
          role,
          signalId,
          subjectId,
        })),
    ).toEqual([
      {
        day: 1,
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.frog-habitat-stress',
        subjectId: 'organism.jp-paddy.frog',
      },
      {
        day: 1,
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.spider-predation-traces',
        subjectId: 'organism.jp-paddy.spider',
      },
      {
        day: 1,
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.rice-water-stress',
        subjectId: 'environment.study01.water',
      },
      {
        day: 1,
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.soil-buffer-present',
        subjectId: 'environment.study01.soil-moisture',
      },
      {
        day: 1,
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.water-retention-falling',
        subjectId: 'environment.study01.water',
      },
      {
        day: 2,
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.leafhopper-feeding-rising',
        subjectId: 'organism.jp-paddy.leafhopper',
      },
      {
        day: 3,
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.frog-habitat-stress',
        subjectId: 'organism.jp-paddy.frog',
      },
      {
        day: 3,
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.guild-activity-falling',
        subjectId: 'organism.jp-paddy.chironomid-proxy',
      },
      {
        day: 3,
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.spider-predation-traces',
        subjectId: 'organism.jp-paddy.spider',
      },
      {
        day: 3,
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.rice-water-stress',
        subjectId: 'environment.study01.water',
      },
      {
        day: 3,
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.soil-buffer-present',
        subjectId: 'environment.study01.soil-moisture',
      },
      {
        day: 3,
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.water-retention-falling',
        subjectId: 'environment.study01.water',
      },
    ]);
    expect(
      Object.fromEntries(
        first.state.populations.map(({ contentId, population }) => [contentId, population.value]),
      ),
    ).toEqual({
      'organism.jp-paddy.chironomid-proxy': 7_300,
      'organism.jp-paddy.frog': 2_550,
      'organism.jp-paddy.leafhopper': 13_400,
      'organism.jp-paddy.rice': 16_800,
      'organism.jp-paddy.spider': 5_750,
    });
    expect(first.stateHash).toBe(EXPECTED_SCENARIO_STATE_HASH);
  });
});
