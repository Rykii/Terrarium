import { describe, expect, it } from 'vitest';

import {
  FIXED_POINT_SCALE,
  RESOLUTION_PIPELINE,
  SIMULATION_STAGES,
  DeterministicRng,
  SimulationInvariantError,
  applyBoundedIntegerDeltas,
  canonicalSerialize,
  createFixedPoint,
  createLiveSimulationCheckpoint,
  createSimulation,
  deriveRandomSubSeed,
  hashDomainEvent,
  hashDomainEvents,
  hashSimulationState,
  resolveDay,
  type AcceptedIntervention,
  type EnvironmentVariableDefinition,
  type InitialWorld,
  type RandomKey,
  type SimulationContent,
  type SimulationInterventionDefinition,
  type SimulationState,
} from './index.js';

const SEED = '000102030405060708090a0b0c0d0e0f';

describe('DeterministicRng', () => {
  it('freezes the SHA-256/xoroshiro128plus keyed fixture', () => {
    const keys = [0, 1, 2].map(randomKey);
    const rng = new DeterministicRng(SEED);

    expect(keys.map((key) => deriveRandomSubSeed(SEED, key))).toEqual([
      3_369_144_692, 304_099_459, 3_039_131_925,
    ]);
    expect(keys.map((key) => rng.uint32(key))).toEqual([
      3_073_306_251, 1_843_384_188, 3_403_319_018,
    ]);
  });

  it('returns the same value for the same key across resolutions', () => {
    const key = randomKey(7);
    expect(new DeterministicRng(SEED).integer(key, -25, 25)).toBe(
      new DeterministicRng(SEED).integer(key, -25, 25),
    );
  });

  it('rejects a duplicate key within one resolution', () => {
    const rng = new DeterministicRng(SEED);
    const key = randomKey(3);
    rng.uint32(key);

    expect(() => rng.uint32(key)).toThrowError(
      expect.objectContaining({ code: 'DUPLICATE_RANDOM_KEY' }),
    );
  });

  it('does not perturb an existing draw when an unrelated draw is inserted', () => {
    const first = randomKey(10);
    const unrelated = { ...randomKey(99), purpose: 'unrelated-fixture' };
    const second = randomKey(11);
    const baseline = new DeterministicRng(SEED);
    const withInsertion = new DeterministicRng(SEED);

    expect(baseline.uint32(first)).toBe(withInsertion.uint32(first));
    withInsertion.uint32(unrelated);
    expect(baseline.uint32(second)).toBe(withInsertion.uint32(second));
  });
});

describe('canonical state and numeric invariants', () => {
  it('canonicalizes input collections independently of authoring order', () => {
    const reversed = createSimulation(createContent(true), createInitialWorld(true), SEED);
    const forward = createSimulation(createContent(false), createInitialWorld(false), SEED);

    expect(reversed.world.cells.map(({ cellId }) => cellId)).toEqual(
      [...reversed.world.cells.map(({ cellId }) => cellId)].sort(),
    );
    expect(reversed.populations.map(({ groupId }) => groupId)).toEqual([
      'group.study01.leafhoppers',
      'group.study01.rice',
    ]);
    expect(reversed.content.environmentVariables.map(({ variableId }) => variableId)).toEqual([
      'environment.jp-paddy.temperature',
      'environment.jp-paddy.water',
    ]);
    expect(hashSimulationState(reversed)).toBe(hashSimulationState(forward));
  });

  it('uses sorted object fields and rejects non-canonical numbers', () => {
    expect(canonicalSerialize({ z: 3, a: { d: 2, c: 1 } })).toBe('{"a":{"c":1,"d":2},"z":3}');
    expect(() => canonicalSerialize({ value: Number.NaN })).toThrowError(
      expect.objectContaining({ code: 'CANONICAL_VALUE_INVALID' }),
    );
    expect(() => createFixedPoint(-0, 'ratio')).toThrowError(
      expect.objectContaining({ code: 'NUMBER_INVALID' }),
    );
    expect(() => createFixedPoint(1, 'unknown' as 'ratio')).toThrowError(
      expect.objectContaining({ code: 'FIXED_POINT_INVALID' }),
    );
  });

  it('performs bounded integer arithmetic without intermediate overflow', () => {
    expect(
      applyBoundedIntegerDeltas(
        Number.MAX_SAFE_INTEGER - 1,
        [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
        0,
        Number.MAX_SAFE_INTEGER,
      ),
    ).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('daily resolver', () => {
  it('exposes every architecture stage in its frozen order', () => {
    expect(RESOLUTION_PIPELINE).toHaveLength(16);
    expect(RESOLUTION_PIPELINE.map(({ stage }) => stage)).toEqual(SIMULATION_STAGES);
    expect(
      RESOLUTION_PIPELINE.filter(({ implementation }) => implementation === 'NO_OP').map(
        ({ stage }) => stage,
      ),
    ).toEqual([
      'FEEDING',
      'PREDATION',
      'PHYSIOLOGICAL_STRESS',
      'DETRITUS_DECOMPOSITION',
      'VEGETATION_GROWTH',
      'OBSERVATION_DERIVATION',
      'HYPOTHESIS_EVIDENCE_EVALUATION',
    ]);
  });

  it('advances a minimal day N to N+1 through environment and population skeletons', () => {
    const state = createSimulation(createContent(true), createInitialWorld(true), SEED);
    const result = resolveDay(state, []);
    const changedCell = result.state.world.cells.find(
      ({ cellId }) => cellId === 'cell.study01.r0c0',
    );

    expect(result.state.day).toBe(2);
    expect(
      changedCell?.environment.find(({ variableId }) => variableId.endsWith('.water')),
    ).toEqual({
      variableId: 'environment.jp-paddy.water',
      value: { value: 2_100, scale: FIXED_POINT_SCALE, unit: 'mm' },
      band: 'FLOODED',
    });
    expect(result.state.populations.map(({ population }) => population.value)).toEqual([
      700, 1_200,
    ]);
    expect(result.events.map(({ eventId }) => eventId)).toEqual([
      'd1-s2-n1',
      'd1-s8-n1',
      'd1-s9-n1',
      'd1-s13-n1',
    ]);
    expect(result.events.map(({ kind }) => kind)).toEqual([
      'ENVIRONMENT_CHANGED',
      'REPRODUCTION_OCCURRED',
      'MORTALITY_OCCURRED',
      'STUDY_EVALUATED',
    ]);
    for (const event of result.events) {
      expect(event.eventHash).toBe(hashDomainEvent(event));
    }
    expect(hashSimulationState(result.state)).toBe(
      'f06d7e8874d2f870d9497342eba6873e7082a052c096a4c9768e05ec2740512f',
    );
    expect(hashDomainEvents(result.events)).toBe(
      '944da6e4e91bf91f9a27ecdf6115a6c4e966eff2f6c933b5e94dd52764ed782d',
    );
  });

  it('produces identical state and event hashes and never mutates its input', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const beforeHash = hashSimulationState(state);
    const first = resolveDay(state, []);
    const second = resolveDay(state, []);

    expect(hashSimulationState(first.state)).toBe(hashSimulationState(second.state));
    expect(hashDomainEvents(first.events)).toBe(hashDomainEvents(second.events));
    expect(hashSimulationState(state)).toBe(beforeHash);
    expect(state.day).toBe(1);
  });

  it('canonicalizes accepted interventions by seat and intervention ID', () => {
    const content = createContent(false);
    const parameterizedContent: SimulationContent = {
      ...content,
      interventions: content.interventions.map((definition) =>
        definition.interventionTypeId === 'intervention.environment.drain-patch'
          ? {
              ...definition,
              parameters: [
                { parameterId: 'parameter.fixture.z', minimum: 0, maximum: 4, step: 1 },
                { parameterId: 'parameter.fixture.a', minimum: 0, maximum: 4, step: 1 },
              ],
            }
          : definition,
      ),
    };
    const state = createSimulation(parameterizedContent, createInitialWorld(false), SEED);
    const interventions: readonly AcceptedIntervention[] = [
      {
        seatId: 'SEAT_B' as const,
        interventionId: 'intervention.fixture.b' as const,
        interventionTypeId: 'intervention.environment.drain-patch' as const,
        targetCellId: 'cell.study01.r0c0',
        parameters: [
          { parameterId: 'parameter.fixture.z', value: 2 },
          { parameterId: 'parameter.fixture.a', value: 1 },
        ],
      },
      {
        seatId: 'SEAT_A' as const,
        interventionId: 'intervention.fixture.a' as const,
        interventionTypeId: 'intervention.environment.irrigate-patch' as const,
        targetCellId: 'cell.study01.r0c1',
        parameters: [],
      },
    ];

    const reversedResult = resolveDay(state, interventions);
    const forwardResult = resolveDay(state, [...interventions].reverse());

    expect(hashSimulationState(reversedResult.state)).toBe(
      hashSimulationState(forwardResult.state),
    );
    expect(hashDomainEvents(reversedResult.events)).toBe(hashDomainEvents(forwardResult.events));
    expect(interventions[0]?.interventionId).toBe('intervention.fixture.b');
    expect(interventions[0]?.parameters.map(({ parameterId }) => parameterId)).toEqual([
      'parameter.fixture.z',
      'parameter.fixture.a',
    ]);
  });

  it('relocates a validated group before later movement and emits a stable fact event', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const intervention: AcceptedIntervention = {
      seatId: 'SEAT_B',
      interventionId: 'intervention.fixture.relocate',
      interventionTypeId: 'intervention.biological.relocate-cluster',
      targetGroupId: 'group.study01.leafhoppers',
      destinationCellId: 'cell.study01.r1c0',
      parameters: [],
    };

    const result = resolveDay(state, [intervention]);

    expect(
      result.state.populations.find(({ groupId }) => groupId.endsWith('.leafhoppers'))?.cellId,
    ).toBe('cell.study01.r1c0');
    expect(result.events).toContainEqual(
      expect.objectContaining({
        eventId: 'd1-s1-n1',
        kind: 'ORGANISM_MOVED',
        payload: {
          groupId: 'group.study01.leafhoppers',
          contentId: 'organism.jp-paddy.leafhopper',
          fromCellId: 'cell.study01.r0c0',
          toCellId: 'cell.study01.r1c0',
        },
      }),
    );
  });

  it('places a refuge that changes suitability and moves a beneficiary toward it', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const intervention: AcceptedIntervention = {
      seatId: 'SEAT_B',
      interventionId: 'intervention.fixture.refuge',
      interventionTypeId: 'intervention.biological.place-refuge',
      targetCellId: 'cell.study01.r0c1',
      parameters: [],
    };

    const result = resolveDay(state, [intervention]);

    expect(result.state.activeRefuges).toEqual([
      {
        interventionId: 'intervention.fixture.refuge',
        cellId: 'cell.study01.r0c1',
        beneficiaryContentIds: ['organism.jp-paddy.leafhopper'],
        suitabilityBonus: fixed(700, 'ratio'),
        activeThroughDay: 2,
      },
    ]);
    expect(result.state.habitatSuitability).toContainEqual({
      groupId: 'group.study01.leafhoppers',
      cellId: 'cell.study01.r0c1',
      score: fixed(700, 'ratio'),
    });
    expect(
      result.state.populations.find(({ groupId }) => groupId.endsWith('.leafhoppers'))?.cellId,
    ).toBe('cell.study01.r0c1');
    expect(result.events.map(({ kind }) => kind)).toContain('REFUGE_PLACED');
    expect(result.events).toContainEqual(
      expect.objectContaining({ eventId: 'd1-s4-n1', kind: 'ORGANISM_MOVED' }),
    );
  });

  it('blocks entry with a one-day exclosure and expires it after ecological stages', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const refuge: AcceptedIntervention = {
      seatId: 'SEAT_A',
      interventionId: 'intervention.fixture.refuge',
      interventionTypeId: 'intervention.biological.place-refuge',
      targetCellId: 'cell.study01.r0c1',
      parameters: [],
    };
    const exclosure: AcceptedIntervention = {
      seatId: 'SEAT_B',
      interventionId: 'intervention.fixture.exclosure',
      interventionTypeId: 'intervention.biological.temporary-exclosure',
      targetCellId: 'cell.study01.r0c1',
      parameters: [],
    };

    const withoutExclosure = resolveDay(state, [refuge]);
    const withExclosure = resolveDay(state, [exclosure, refuge]);

    expect(
      withoutExclosure.state.populations.find(({ groupId }) => groupId.endsWith('.leafhoppers'))
        ?.cellId,
    ).toBe('cell.study01.r0c1');
    expect(
      withExclosure.state.populations.find(({ groupId }) => groupId.endsWith('.leafhoppers'))
        ?.cellId,
    ).toBe('cell.study01.r0c0');
    expect(withExclosure.state.activeExclosures).toEqual([]);
    expect(withExclosure.events.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(['EXCLOSURE_PLACED', 'INTERVENTION_EFFECT_EXPIRED']),
    );
  });

  it('keeps duration two active through the next day and then expires deterministically', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const first = resolveDay(state, [
      {
        seatId: 'SEAT_B',
        interventionId: 'intervention.fixture.refuge',
        interventionTypeId: 'intervention.biological.place-refuge',
        targetCellId: 'cell.study01.r0c1',
        parameters: [],
      },
    ]);

    const second = resolveDay(first.state, []);

    expect(first.state.activeRefuges[0]?.activeThroughDay).toBe(2);
    expect(second.state.day).toBe(3);
    expect(second.state.activeRefuges).toEqual([]);
    expect(second.state.habitatSuitability).toEqual([]);
    expect(second.events).toContainEqual(
      expect.objectContaining({
        eventId: 'd2-s12-n1',
        kind: 'INTERVENTION_EFFECT_EXPIRED',
        payload: {
          interventionId: 'intervention.fixture.refuge',
          cellId: 'cell.study01.r0c1',
          effectKind: 'REFUGE',
        },
      }),
    );
  });

  it('executes compiled environment and population effects while no-intervention is empty', () => {
    const content = createContent(false);
    const contentWithPopulationEffect: SimulationContent = {
      ...content,
      interventions: content.interventions.map((definition) =>
        definition.interventionTypeId === 'intervention.environment.shade-patch'
          ? {
              ...definition,
              effects: [
                ...definition.effects,
                {
                  kind: 'CHANGE_POPULATION' as const,
                  contentId: 'organism.jp-paddy.leafhopper' as const,
                  target: 'ALL_GROUPS' as const,
                  delta: fixed(200, 'population_milli'),
                },
              ],
            }
          : definition,
      ),
    };
    const state = createSimulation(contentWithPopulationEffect, createInitialWorld(false), SEED);
    const baseline = resolveDay(state, []);
    const noOp = resolveDay(state, [
      {
        seatId: 'SEAT_A',
        interventionId: 'intervention.fixture.none',
        interventionTypeId: 'intervention.environment.no-intervention',
        parameters: [],
      },
    ]);
    const applied = resolveDay(state, [
      {
        seatId: 'SEAT_A',
        interventionId: 'intervention.fixture.shade',
        interventionTypeId: 'intervention.environment.shade-patch',
        targetCellId: 'cell.study01.r0c2',
        parameters: [],
      },
    ]);

    expect(hashSimulationState(noOp.state)).toBe(hashSimulationState(baseline.state));
    expect(hashDomainEvents(noOp.events)).toBe(hashDomainEvents(baseline.events));
    expect(
      applied.state.populations.find(({ groupId }) => groupId.endsWith('.leafhoppers'))?.population
        .value,
    ).toBe(900);
    expect(applied.events.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(['ENVIRONMENT_CHANGED', 'POPULATION_CHANGED']),
    );
  });

  it('rejects invalid targets, numeric parameters, and duplicate intervention IDs atomically', () => {
    const content = createContent(false);
    const parameterized: SimulationContent = {
      ...content,
      interventions: content.interventions.map((definition) =>
        definition.interventionTypeId === 'intervention.environment.irrigate-patch'
          ? {
              ...definition,
              parameters: [
                {
                  parameterId: 'parameter.fixture.quantity' as const,
                  minimum: 1,
                  maximum: 5,
                  step: 2,
                },
              ],
            }
          : definition,
      ),
    };
    const state = createSimulation(parameterized, createInitialWorld(false), SEED);
    const before = hashSimulationState(state);

    expect(() =>
      resolveDay(state, [
        {
          seatId: 'SEAT_A',
          interventionId: 'intervention.fixture.invalid-target',
          interventionTypeId: 'intervention.biological.place-refuge',
          targetCellId: 'cell.study01.missing',
          parameters: [],
        },
      ]),
    ).toThrowError(expect.objectContaining({ code: 'REFERENCE_MISSING' }));
    expect(() =>
      resolveDay(state, [
        {
          seatId: 'SEAT_A',
          interventionId: 'intervention.fixture.invalid-parameter',
          interventionTypeId: 'intervention.environment.irrigate-patch',
          targetCellId: 'cell.study01.r0c0',
          parameters: [{ parameterId: 'parameter.fixture.quantity', value: 4 }],
        },
      ]),
    ).toThrowError(expect.objectContaining({ code: 'STATE_INVALID' }));
    const duplicate: AcceptedIntervention = {
      seatId: 'SEAT_A',
      interventionId: 'intervention.fixture.duplicate',
      interventionTypeId: 'intervention.environment.no-intervention',
      parameters: [],
    };
    expect(() => resolveDay(state, [duplicate, { ...duplicate, seatId: 'SEAT_B' }])).toThrowError(
      expect.objectContaining({ code: 'DUPLICATE_ID' }),
    );
    expect(hashSimulationState(state)).toBe(before);
  });

  it('produces identical intervention state and event hashes without mutating inputs', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const interventions: AcceptedIntervention[] = [
      {
        seatId: 'SEAT_B',
        interventionId: 'intervention.fixture.refuge',
        interventionTypeId: 'intervention.biological.place-refuge',
        targetCellId: 'cell.study01.r0c1',
        parameters: [],
      },
    ];
    const beforeState = hashSimulationState(state);
    const beforeInterventions = canonicalSerialize(interventions);

    const first = resolveDay(state, interventions);
    const second = resolveDay(state, interventions);

    expect(hashSimulationState(first.state)).toBe(hashSimulationState(second.state));
    expect(hashDomainEvents(first.events)).toBe(hashDomainEvents(second.events));
    expect(hashSimulationState(state)).toBe(beforeState);
    expect(canonicalSerialize(interventions)).toBe(beforeInterventions);
  });

  it('does not freeze or otherwise mutate a valid mutable input graph', () => {
    const immutable = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const mutable = JSON.parse(canonicalSerialize(immutable)) as SimulationState;

    resolveDay(mutable, []);

    expect(Object.isFrozen(mutable)).toBe(false);
    expect(Object.isFrozen(mutable.content)).toBe(false);
    expect(Object.isFrozen(mutable.world.cells[0])).toBe(false);
    expect(mutable.day).toBe(1);
  });

  it('fails atomically when an input invariant is illegal', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const validStateHash = hashSimulationState(state);
    const firstCell = state.world.cells[0];
    const firstEnvironment = firstCell?.environment[0];
    expect(firstCell).toBeDefined();
    expect(firstEnvironment).toBeDefined();
    if (firstCell === undefined || firstEnvironment === undefined) {
      throw new Error('fixture unexpectedly empty');
    }
    const invalidValue = { ...firstEnvironment.value, value: Number.POSITIVE_INFINITY };
    const invalidState = {
      ...state,
      world: {
        ...state.world,
        cells: [
          {
            ...firstCell,
            environment: [
              { ...firstEnvironment, value: invalidValue },
              ...firstCell.environment.slice(1),
            ],
          },
          ...state.world.cells.slice(1),
        ],
      },
    } as SimulationState;

    expect(() => resolveDay(invalidState, [])).toThrowError(SimulationInvariantError);
    expect(invalidState.day).toBe(1);
    expect(invalidState.world.cells[0]?.environment[0]?.value.value).toBe(Number.POSITIVE_INFINITY);
    expect(hashSimulationState(state)).toBe(validStateHash);
  });

  it('creates only the full-state live commit boundary', () => {
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const checkpoint = createLiveSimulationCheckpoint(state);

    expect(Object.keys(checkpoint).sort()).toEqual(['kind', 'state', 'stateHash']);
    expect(checkpoint.state).not.toBe(state);
    expect(checkpoint.state).toEqual(state);
    expect(checkpoint.stateHash).toBe(hashSimulationState(state));
  });
});

function randomKey(ordinal: number): RandomKey {
  return {
    day: 1,
    stage: 'HYDROLOGY_ENVIRONMENT',
    ruleId: 'rule.fixture.water-draw',
    subjectId: 'cell.study01.r0c0',
    purpose: 'rng-fixture',
    ordinal,
  };
}

function createContent(reverse: boolean): SimulationContent {
  const water: EnvironmentVariableDefinition = {
    variableId: 'environment.jp-paddy.water',
    unit: 'mm',
    minimum: fixed(0, 'mm'),
    maximum: fixed(3_000, 'mm'),
    bands: [
      { band: 'DAMP', maximumInclusive: fixed(999, 'mm') },
      { band: 'WET', maximumInclusive: fixed(1_999, 'mm') },
      { band: 'FLOODED', maximumInclusive: fixed(3_000, 'mm') },
    ],
  };
  const temperature: EnvironmentVariableDefinition = {
    variableId: 'environment.jp-paddy.temperature',
    unit: 'celsius_milli',
    minimum: fixed(10_000, 'celsius_milli'),
    maximum: fixed(40_000, 'celsius_milli'),
    bands: [
      { band: 'COOL', maximumInclusive: fixed(19_999, 'celsius_milli') },
      { band: 'MILD', maximumInclusive: fixed(29_999, 'celsius_milli') },
      { band: 'HOT', maximumInclusive: fixed(40_000, 'celsius_milli') },
    ],
  };
  const variables = reverse ? [water, temperature] : [temperature, water];
  const populationProgressions = [
    {
      ruleId: 'rule.population.rice-growth' as const,
      stage: 'REPRODUCTION' as const,
      targetContentId: 'organism.jp-paddy.rice' as const,
      magnitudePerDay: fixed(200, 'population_milli'),
      minimumPopulation: fixed(0, 'population_milli'),
      maximumPopulation: fixed(10_000, 'population_milli'),
    },
    {
      ruleId: 'rule.population.leafhopper-mortality' as const,
      stage: 'MORTALITY' as const,
      targetContentId: 'organism.jp-paddy.leafhopper' as const,
      magnitudePerDay: fixed(100, 'population_milli'),
      minimumPopulation: fixed(0, 'population_milli'),
      maximumPopulation: fixed(10_000, 'population_milli'),
    },
  ];

  return {
    schemaVersion: 1,
    engineContractVersion: 1,
    contentHash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    studyId: 'study.jp-paddy.living-paddy',
    observationPeriodDays: 4,
    environmentVariables: variables,
    environmentProgressions: [
      {
        ruleId: 'rule.environment.water-rise',
        variableId: 'environment.jp-paddy.water',
        targetCellIds: ['cell.study01.r0c0'],
        deltaPerDay: fixed(200, 'mm'),
      },
    ],
    populationProgressions: reverse
      ? populationProgressions
      : [...populationProgressions].reverse(),
    interventions: createInterventionDefinitions(reverse),
  };
}

function createInterventionDefinitions(
  reverse: boolean,
): readonly SimulationInterventionDefinition[] {
  const definitions: SimulationInterventionDefinition[] = [
    {
      interventionTypeId: 'intervention.environment.irrigate-patch',
      target: 'CELL',
      parameters: [],
      effects: [
        {
          kind: 'CHANGE_ENVIRONMENT',
          variableId: 'environment.jp-paddy.water',
          target: 'SELECTED_HEX',
          delta: fixed(300, 'mm'),
        },
      ],
    },
    {
      interventionTypeId: 'intervention.environment.drain-patch',
      target: 'CELL',
      parameters: [],
      effects: [
        {
          kind: 'CHANGE_ENVIRONMENT',
          variableId: 'environment.jp-paddy.water',
          target: 'SELECTED_HEX',
          delta: fixed(-300, 'mm'),
        },
      ],
    },
    {
      interventionTypeId: 'intervention.environment.shade-patch',
      target: 'CELL',
      parameters: [],
      effects: [
        {
          kind: 'CHANGE_ENVIRONMENT',
          variableId: 'environment.jp-paddy.temperature',
          target: 'SELECTED_HEX',
          delta: fixed(-1_000, 'celsius_milli'),
        },
      ],
    },
    {
      interventionTypeId: 'intervention.environment.no-intervention',
      target: 'WORLD',
      parameters: [],
      effects: [],
    },
    {
      interventionTypeId: 'intervention.biological.relocate-cluster',
      target: 'ORGANISM_GROUP',
      parameters: [],
      effects: [{ kind: 'RELOCATE_GROUP' }],
    },
    {
      interventionTypeId: 'intervention.biological.place-refuge',
      target: 'CELL',
      parameters: [],
      effects: [
        {
          kind: 'PLACE_REFUGE',
          beneficiaryContentIds: ['organism.jp-paddy.leafhopper'],
          suitabilityBonus: fixed(700, 'ratio'),
          durationDays: 2,
        },
      ],
    },
    {
      interventionTypeId: 'intervention.biological.temporary-exclosure',
      target: 'CELL',
      parameters: [],
      effects: [
        {
          kind: 'PLACE_EXCLOSURE',
          excludedContentIds: ['organism.jp-paddy.leafhopper'],
          durationDays: 1,
        },
      ],
    },
    {
      interventionTypeId: 'intervention.biological.no-intervention',
      target: 'WORLD',
      parameters: [],
      effects: [],
    },
  ];
  return reverse ? [...definitions].reverse() : definitions;
}

function createInitialWorld(reverse: boolean): InitialWorld {
  const cells = Array.from({ length: 49 }, (_, index) => {
    const row = Math.floor(index / 7);
    const column = index % 7;
    const environment = [
      {
        variableId: 'environment.jp-paddy.temperature' as const,
        value: fixed(25_000, 'celsius_milli'),
      },
      {
        variableId: 'environment.jp-paddy.water' as const,
        value: fixed(column === 0 && row === 0 ? 1_900 : 1_000, 'mm'),
      },
    ];
    return {
      cellId: `cell.study01.r${row}c${column}` as const,
      coordinate: { column, row },
      terrain: 'RICE' as const,
      environment: reverse ? [...environment].reverse() : environment,
    };
  });
  const populations = [
    {
      groupId: 'group.study01.leafhoppers' as const,
      contentId: 'organism.jp-paddy.leafhopper' as const,
      cellId: 'cell.study01.r0c0' as const,
      population: fixed(800, 'population_milli'),
    },
    {
      groupId: 'group.study01.rice' as const,
      contentId: 'organism.jp-paddy.rice' as const,
      cellId: 'cell.study01.r0c1' as const,
      population: fixed(1_000, 'population_milli'),
    },
  ];

  return {
    day: 1,
    layout: 'HEX_ODD_R',
    width: 7,
    height: 7,
    cells: reverse ? [...cells].reverse() : cells,
    populations: reverse ? [...populations].reverse() : populations,
  };
}

function fixed(value: number, unit: Parameters<typeof createFixedPoint>[1]) {
  return { value, scale: FIXED_POINT_SCALE, unit } as const;
}
