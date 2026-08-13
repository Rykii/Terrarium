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
      'APPLY_ACCEPTED_INTERVENTIONS',
      'HABITAT_SUITABILITY',
      'ORGANISM_MOVEMENT',
      'FEEDING',
      'PREDATION',
      'PHYSIOLOGICAL_STRESS',
      'DETRITUS_DECOMPOSITION',
      'VEGETATION_GROWTH',
      'ECOLOGICAL_FEEDBACK',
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
      'd9d0ca313d08167cb44fc99f5dc034cb48883d79908fe76507aef4935586ae08',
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
    const state = createSimulation(createContent(false), createInitialWorld(false), SEED);
    const interventions: readonly AcceptedIntervention[] = [
      {
        seatId: 'SEAT_B' as const,
        interventionId: 'intervention.fixture.b' as const,
        interventionTypeId: 'intervention-type.fixture.water' as const,
        targetId: 'cell.study01.r0c0',
        parameters: [
          { parameterId: 'parameter.fixture.z', value: 2 },
          { parameterId: 'parameter.fixture.a', value: 1 },
        ],
      },
      {
        seatId: 'SEAT_A' as const,
        interventionId: 'intervention.fixture.a' as const,
        interventionTypeId: 'intervention-type.fixture.water' as const,
        targetId: 'cell.study01.r0c1',
        parameters: [],
      },
    ];

    const reversedResult = resolveDay(state, interventions);
    const forwardResult = resolveDay(state, [...interventions].reverse());

    expect(hashSimulationState(reversedResult.state)).toBe(
      hashSimulationState(forwardResult.state),
    );
    expect(hashDomainEvents(reversedResult.events)).toBe(hashDomainEvents(forwardResult.events));
    expect(interventions[0]?.parameters.map(({ parameterId }) => parameterId)).toEqual([
      'parameter.fixture.z',
      'parameter.fixture.a',
    ]);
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
  };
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
