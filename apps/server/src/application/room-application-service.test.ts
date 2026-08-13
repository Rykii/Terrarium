import { Decoder, Encoder } from '@colyseus/schema';
import type { CompiledContentBundle, RuntimeStudyDefinition } from '@terrarium/game-content';
import {
  PROTOCOL_VERSION,
  TerrariumRoomState,
  bindStateViewRole,
  clientCommandSchema,
  createUnassignedStateView,
  interventionProposalPayloadSchema,
  type ClientCommand,
  type ClientMessageType,
  type CommandRejected,
  type ObserverRole,
  type SeatId,
} from '@terrarium/game-protocol';
import { Deferred, type Client } from '@colyseus/core';
import {
  createFixedPoint,
  createSimulation,
  resolveDay,
  type AcceptedIntervention,
  type CellId,
  type DomainEvent,
  type InterventionId,
  type OrganismGroupId,
  type ResolveDayResult,
  type SimulationContent,
  type SimulationInterventionDefinition,
  type SimulationState,
} from '@terrarium/simulation-core';
import { describe, expect, it, vi } from 'vitest';

import {
  RoomApplicationService,
  type AcceptedInterventionMappingInput,
  type RoomApplicationServiceOptions,
} from './room-application-service.js';
import { commitProjection } from '../projections/index.js';
import { TerrariumRoom, type LiveExperimentLifecyclePort } from '../rooms/index.js';

const CONTENT_HASH = 'a'.repeat(64);
const HELD_SCIENTIFIC_NAME = 'Chironomus secretus';
const ENVIRONMENTAL_REPORT_TEXT = 'Environmental water pattern is falling.';
const BIOLOGICAL_REPORT_TEXT = 'Paddy midge guild shows a rising population trend.';

const FIXTURE_SIMULATION_INTERVENTIONS: readonly SimulationInterventionDefinition[] = [
  {
    interventionTypeId: 'intervention.environment.irrigate-patch',
    target: 'CELL',
    parameters: [],
    effects: [
      {
        kind: 'CHANGE_ENVIRONMENT',
        variableId: 'environment.study01.water',
        target: 'SELECTED_HEX',
        delta: createFixedPoint(100, 'ratio'),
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
        variableId: 'environment.study01.water',
        target: 'SELECTED_HEX',
        delta: createFixedPoint(-100, 'ratio'),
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
        variableId: 'environment.study01.water',
        target: 'SELECTED_HEX',
        delta: createFixedPoint(50, 'ratio'),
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
        beneficiaryContentIds: ['organism.jp-paddy.chironomid-proxy'],
        suitabilityBonus: createFixedPoint(700, 'ratio'),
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
        excludedContentIds: ['organism.jp-paddy.chironomid-proxy'],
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

function cellsFixture() {
  return Array.from({ length: 49 }, (_, index) => {
    const column = index % 7;
    const row = Math.floor(index / 7);
    return {
      cellId: `cell.study01.c${column}-r${row}` as const,
      coordinate: { column, row },
      terrain: (index === 0 ? 'RICE' : 'SHALLOW_WATER') as 'RICE' | 'SHALLOW_WATER',
      environment: [
        {
          variableId: 'environment.study01.water' as const,
          value: createFixedPoint(600, 'ratio'),
        },
      ],
    };
  });
}

function intervention(
  id: RuntimeStudyDefinition['interventions'][number]['id'],
  role: ObserverRole,
  target: 'WORLD' | 'HEX' | 'ORGANISM_GROUP',
  capacityCost: number,
): RuntimeStudyDefinition['interventions'][number] {
  const simulationDefinition = FIXTURE_SIMULATION_INTERVENTIONS.find(
    ({ interventionTypeId }) => interventionTypeId === id,
  );
  if (simulationDefinition === undefined) {
    throw new Error(`Missing simulation fixture definition for ${id}.`);
  }
  return {
    id,
    role,
    target,
    capacityCost,
    parameters: [],
    validationRule: { kind: 'ALWAYS' },
    modelEffects: simulationDefinition.effects,
  };
}

function contentBundle(): CompiledContentBundle {
  const simulationContent: SimulationContent = {
    schemaVersion: 1 as const,
    engineContractVersion: 1 as const,
    contentHash: CONTENT_HASH,
    studyId: 'study.jp-paddy.living-paddy' as const,
    observationPeriodDays: 4,
    environmentVariables: [
      {
        variableId: 'environment.study01.water' as const,
        unit: 'ratio' as const,
        minimum: createFixedPoint(0, 'ratio'),
        maximum: createFixedPoint(1_000, 'ratio'),
        bands: [
          { band: 'DRY', maximumInclusive: createFixedPoint(299, 'ratio') },
          { band: 'DAMP', maximumInclusive: createFixedPoint(499, 'ratio') },
          { band: 'WET', maximumInclusive: createFixedPoint(799, 'ratio') },
          { band: 'FLOODED', maximumInclusive: createFixedPoint(1_000, 'ratio') },
        ],
      },
    ],
    environmentProgressions: [
      {
        ruleId: 'rule.study01.water-loss' as const,
        variableId: 'environment.study01.water' as const,
        targetCellIds: ['cell.study01.c0-r0' as const],
        deltaPerDay: createFixedPoint(-150, 'ratio'),
      },
    ],
    populationProgressions: [
      {
        ruleId: 'rule.study01.guild-growth' as const,
        stage: 'REPRODUCTION' as const,
        targetContentId: 'organism.jp-paddy.chironomid-proxy' as const,
        magnitudePerDay: createFixedPoint(200, 'population_milli'),
        minimumPopulation: createFixedPoint(0, 'population_milli'),
        maximumPopulation: createFixedPoint(10_000, 'population_milli'),
      },
    ],
    interventions: FIXTURE_SIMULATION_INTERVENTIONS,
  };
  const runtimeStudy: RuntimeStudyDefinition = {
    id: 'study.jp-paddy.living-paddy',
    simulationContent,
    initialWorld: {
      day: 1,
      layout: 'HEX_ODD_R',
      width: 7,
      height: 7,
      cells: cellsFixture(),
      populations: [
        {
          groupId: 'group.study01.rice' as const,
          contentId: 'organism.jp-paddy.rice' as const,
          cellId: 'cell.study01.c0-r0' as const,
          population: createFixedPoint(2_000, 'population_milli'),
        },
        {
          groupId: 'group.study01.chironomid' as const,
          contentId: 'organism.jp-paddy.chironomid-proxy' as const,
          cellId: 'cell.study01.c1-r0' as const,
          population: createFixedPoint(1_000, 'population_milli'),
        },
      ],
    },
    interventions: [
      intervention('intervention.environment.irrigate-patch', 'ENVIRONMENTAL', 'HEX', 1),
      intervention('intervention.environment.drain-patch', 'ENVIRONMENTAL', 'HEX', 1),
      intervention('intervention.environment.shade-patch', 'ENVIRONMENTAL', 'HEX', 1),
      intervention('intervention.environment.no-intervention', 'ENVIRONMENTAL', 'WORLD', 0),
      intervention('intervention.biological.relocate-cluster', 'BIOLOGICAL', 'ORGANISM_GROUP', 1),
      intervention('intervention.biological.place-refuge', 'BIOLOGICAL', 'HEX', 1),
      intervention('intervention.biological.temporary-exclosure', 'BIOLOGICAL', 'HEX', 2),
      intervention('intervention.biological.no-intervention', 'BIOLOGICAL', 'WORLD', 0),
    ],
    constraints: [],
    outcomeRules: [
      {
        id: 'outcome-rule.study01.inconclusive',
        outcome: 'INCONCLUSIVE',
        terminal: true,
        priority: 1,
        when: { kind: 'ALWAYS' },
        reasonIds: ['reason.study01.period-complete'],
      },
    ],
    observationTemplates: [
      {
        id: 'observation.study01.water-trend',
        role: 'ENVIRONMENTAL',
        trigger: { kind: 'ALWAYS' },
        salience: 500,
        cooldownDays: 0,
        signalId: 'signal.study01.water-trend',
        presentation: {
          qualitativeText: `Unsafe authored text: ${HELD_SCIENTIFIC_NAME}`,
          trend: 'FALLING',
          precision: 'BANDED',
        },
        publicClaimIds: [],
      },
      {
        id: 'observation.study01.guild-trend',
        role: 'BIOLOGICAL',
        trigger: { kind: 'ALWAYS' },
        salience: 500,
        cooldownDays: 0,
        signalId: 'signal.study01.guild-population',
        presentation: {
          qualitativeText: `Unsafe authored text: ${HELD_SCIENTIFIC_NAME}`,
          trend: 'RISING',
          precision: 'QUALITATIVE',
        },
        publicClaimIds: [],
      },
    ],
    evidenceRules: [],
  };

  return {
    manifest: {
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
      generatedAt: '2026-08-13T00:00:00.000Z',
      contentHash: CONTENT_HASH,
    },
    runtime: {
      organisms: {
        'organism.jp-paddy.rice': {
          contentId: 'organism.jp-paddy.rice',
          rosterSlotId: 'slot.jp-paddy.rice',
          entityKind: 'species',
          scienceSubjectId: 'taxon.jp.oryza-sativa',
          gateStatus: 'APPROVED',
          playerVisibility: 'PUBLIC_SPECIES',
          role: 'PRODUCER',
          parameters: {},
          interactionIds: [],
        },
        'organism.jp-paddy.chironomid-proxy': {
          contentId: 'organism.jp-paddy.chironomid-proxy',
          rosterSlotId: 'slot.jp-paddy.chironomid',
          entityKind: 'functional_group',
          scienceSubjectId: 'taxon.jp-paddy.chironomid-guild',
          gateStatus: 'HOLD',
          playerVisibility: 'PUBLIC_FUNCTIONAL_GROUP',
          role: 'CONSUMER',
          parameters: {},
          interactionIds: [],
        },
      },
      interactions: [],
      studies: { 'study.jp-paddy.living-paddy': runtimeStudy },
      abstractions: {},
    },
    player: {
      organisms: {
        'organism.jp-paddy.rice': {
          contentId: 'organism.jp-paddy.rice',
          rosterSlotId: 'slot.jp-paddy.rice',
          entityKind: 'species',
          commonName: 'Rice',
          scientificName: 'Oryza sativa',
          facts: [
            {
              text: 'Rice forms the producer structure of the paddy.',
              claimIds: ['claim.science.rice'],
              sourceIds: ['source.rice'],
            },
          ],
          sourceIds: ['source.rice'],
        },
        'organism.jp-paddy.chironomid-proxy': {
          contentId: 'organism.jp-paddy.chironomid-proxy',
          rosterSlotId: 'slot.jp-paddy.chironomid',
          entityKind: 'functional_group',
          commonName: 'Paddy midge guild',
          facts: [
            {
              text: 'This entry represents a functional group only.',
              claimIds: ['claim.science.midge-guild'],
              sourceIds: ['source.guild'],
            },
          ],
          sourceIds: ['source.guild'],
        },
      },
      studies: {
        'study.jp-paddy.living-paddy': {
          studyId: 'study.jp-paddy.living-paddy',
          title: 'A Living Paddy',
          researchQuestion: 'Can this miniature paddy remain stable?',
          observationPeriodDays: 4,
          roster: [
            {
              slotId: 'slot.jp-paddy.rice',
              entityContentId: 'organism.jp-paddy.rice',
            },
            {
              slotId: 'slot.jp-paddy.chironomid',
              entityContentId: 'organism.jp-paddy.chironomid-proxy',
            },
          ],
          interventions: runtimeStudy.interventions.map((entry) => ({
            id: entry.id,
            role: entry.role,
            target: entry.target,
            capacityCost: entry.capacityCost,
            playerText: `Use ${entry.id}.`,
          })),
        },
      },
      sources: {
        'source.rice': {
          sourceId: 'source.rice',
          title: 'Rice paddy source',
          year: 2020,
          locatorUrl: 'https://example.test/rice',
        },
        'source.guild': {
          sourceId: 'source.guild',
          title: 'Paddy guild source',
          year: 2021,
          locatorUrl: 'https://example.test/guild',
        },
      },
    },
    audit: {
      scienceSubjectIds: ['taxon.jp.oryza-sativa', 'taxon.jp-paddy.chironomid-guild'],
      abstractionIds: ['abstraction.study01.water-guild'],
      sourceIds: ['source.guild', 'source.rice'],
    },
  };
}

let commandSequence = 0;

function nextCommandId(): string {
  commandSequence += 1;
  return `00000000-0000-4000-8000-${String(commandSequence).padStart(12, '0')}`;
}

function mapAcceptedInterventions(
  inputs: readonly AcceptedInterventionMappingInput[],
): readonly AcceptedIntervention[] {
  return inputs.map(({ seatId, proposal }) => {
    const base = {
      seatId,
      interventionId: proposal.interventionId as InterventionId,
      parameters: [] as const,
    };
    switch (proposal.typeId) {
      case 'intervention.environment.irrigate-patch':
      case 'intervention.environment.drain-patch':
      case 'intervention.environment.shade-patch':
      case 'intervention.biological.place-refuge':
      case 'intervention.biological.temporary-exclosure':
        return {
          ...base,
          interventionTypeId: proposal.typeId,
          targetCellId: proposal.targetId as CellId,
        };
      case 'intervention.biological.relocate-cluster':
        return {
          ...base,
          interventionTypeId: proposal.typeId,
          targetGroupId: proposal.targetId as OrganismGroupId,
          destinationCellId: proposal.parameters.destinationCellId as CellId,
        };
      case 'intervention.environment.no-intervention':
      case 'intervention.biological.no-intervention':
        return { ...base, interventionTypeId: proposal.typeId };
    }
  });
}

function command(
  type: ClientMessageType,
  expectedRevision: number,
  payload: unknown,
  commandId = nextCommandId(),
): ClientCommand {
  return clientCommandSchema.parse({
    type,
    command: { protocolVersion: PROTOCOL_VERSION, commandId, expectedRevision, payload },
  });
}

function createService(options: Partial<RoomApplicationServiceOptions> = {}) {
  return new RoomApplicationService({
    bundle: contentBundle(),
    seed: '0123456789abcdef0123456789abcdef',
    mapAcceptedInterventions,
    ...options,
  });
}

function execute(
  service: RoomApplicationService,
  seatId: SeatId,
  type: ClientMessageType,
  payload: unknown,
) {
  return service.execute(seatId, command(type, service.projection.revision, payload));
}

function joinBoth(service: RoomApplicationService): void {
  service.joinSeat('SEAT_A', 'session-a');
  service.joinSeat('SEAT_B', 'session-b');
}

function startObserving(service: RoomApplicationService): void {
  joinBoth(service);
  expect(
    execute(service, 'SEAT_A', 'session.role.select', { role: 'ENVIRONMENTAL' }).accepted,
  ).toBe(true);
  expect(execute(service, 'SEAT_B', 'session.role.select', { role: 'BIOLOGICAL' }).accepted).toBe(
    true,
  );
  expect(execute(service, 'SEAT_A', 'session.ready.set', { ready: true }).accepted).toBe(true);
  expect(execute(service, 'SEAT_B', 'session.ready.set', { ready: true }).accepted).toBe(true);
  expect(service.phase).toBe('OBSERVING');
}

function errorCode(result: ReturnType<RoomApplicationService['execute']>) {
  return (result.response as CommandRejected).error?.code;
}

function advanceToWatching(service: RoomApplicationService): void {
  expect(execute(service, 'SEAT_A', 'day.advance.setReady', { ready: true }).accepted).toBe(true);
  expect(execute(service, 'SEAT_B', 'day.advance.setReady', { ready: true }).accepted).toBe(true);
  expect(service.phase).toBe('WATCHING');
}

function completePlayback(service: RoomApplicationService): void {
  const playbackId = service.playbackId;
  expect(execute(service, 'SEAT_A', 'watch.complete', { playbackId }).accepted).toBe(true);
  expect(execute(service, 'SEAT_B', 'watch.complete', { playbackId }).accepted).toBe(true);
  expect(service.phase).toBe('REFLECTING');
}

function continueReflection(service: RoomApplicationService): void {
  expect(execute(service, 'SEAT_A', 'reflection.continue.setReady', { ready: true }).accepted).toBe(
    true,
  );
  expect(execute(service, 'SEAT_B', 'reflection.continue.setReady', { ready: true }).accepted).toBe(
    true,
  );
}

function observationEvents(result: ResolveDayResult): readonly DomainEvent[] {
  const eventHash = 'b'.repeat(64);
  return [
    ...result.events,
    {
      eventId: `d${result.state.day - 1}-s14-n900`,
      eventHash,
      day: result.state.day - 1,
      stage: 'OBSERVATION_DERIVATION',
      ordinal: 900,
      kind: 'OBSERVATION_CANDIDATE',
      visibility: 'ROLE_CANDIDATE',
      payload: {
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.water-trend',
        cellId: 'cell.study01.c0-r0',
      },
    },
    {
      eventId: `d${result.state.day - 1}-s14-n901`,
      eventHash,
      day: result.state.day - 1,
      stage: 'OBSERVATION_DERIVATION',
      ordinal: 901,
      kind: 'OBSERVATION_CANDIDATE',
      visibility: 'ROLE_CANDIDATE',
      payload: {
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.guild-population',
        subjectId: 'group.study01.chironomid',
        cellId: 'cell.study01.c1-r0',
      },
    },
  ] as readonly DomainEvent[];
}

function resolverWithObservations(
  state: Readonly<SimulationState>,
  interventions: Parameters<typeof resolveDay>[1],
): ResolveDayResult {
  const result = resolveDay(state, interventions);
  return { ...result, events: observationEvents(result) };
}

function encodedRoleViews(state: TerrariumRoomState) {
  const encoder = new Encoder(state);
  const views = {
    ENVIRONMENTAL: createUnassignedStateView(),
    BIOLOGICAL: createUnassignedStateView(),
  } as const;
  bindStateViewRole(views.ENVIRONMENTAL, state, 'ENVIRONMENTAL');
  bindStateViewRole(views.BIOLOGICAL, state, 'BIOLOGICAL');
  const shared = { offset: 0 };
  encoder.encodeAll(shared);
  return Object.fromEntries(
    (['ENVIRONMENTAL', 'BIOLOGICAL'] as const).map((role) => {
      const bytes = encoder.encodeAllView(views[role], shared.offset, {
        offset: shared.offset,
      });
      const decoded = new TerrariumRoomState();
      new Decoder(decoded).decode(bytes);
      return [role, { bytes, decoded }] as const;
    }),
  ) as Record<ObserverRole, { bytes: Uint8Array; decoded: TerrariumRoomState }>;
}

function bytesContain(bytes: Uint8Array, text: string): boolean {
  const needle = new TextEncoder().encode(text);
  return bytes.some((_value, start) =>
    needle.every((expected, offset) => bytes[start + offset] === expected),
  );
}

describe('RoomApplicationService', () => {
  it('advances revision exactly once for each visible seat lifecycle transition', () => {
    const service = createService();

    const firstJoin = service.joinSeat('SEAT_A', 'session-a').projection;
    expect(firstJoin.revision).toBe(1);
    const secondJoin = service.joinSeat('SEAT_B', 'session-b').projection;
    expect(secondJoin.revision).toBe(2);
    expect(secondJoin.participants.has('SEAT_B')).toBe(true);

    const dropped = service.markDropped('SEAT_A', 'session-a');
    expect(dropped.revision).toBe(3);
    expect(dropped.peerPresence).toBe('PAUSED_PEER_ABSENT');
    expect(dropped.participants.get('SEAT_A')?.connection).toBe('RECONNECTING');

    const duplicateDrop = service.markDropped('SEAT_A', 'session-a');
    expect(duplicateDrop).toBe(dropped);
    expect(duplicateDrop.revision).toBe(3);

    const reconnected = service.markReconnected('SEAT_A', 'session-a');
    expect(reconnected.revision).toBe(4);
    expect(reconnected.peerPresence).toBe('ACTIVE');
    expect(reconnected.participants.get('SEAT_A')?.connection).toBe('CONNECTED');

    const released = service.finalLeave('SEAT_B', 'session-b');
    expect(released.releasedUnassignedSecondSeat).toBe(true);
    expect(released.projection.revision).toBe(5);
    expect(released.projection.participants.has('SEAT_B')).toBe(false);
    expect(Number.isSafeInteger(released.projection.revision)).toBe(true);
  });

  it('freezes the lifecycle table through the terminal outcome', () => {
    const service = createService();
    startObserving(service);

    for (let resolvedDays = 1; resolvedDays <= 3; resolvedDays += 1) {
      advanceToWatching(service);
      expect(service.projection.day).toBe(resolvedDays + 1);
      completePlayback(service);
      continueReflection(service);
      expect(service.phase).toBe(resolvedDays === 3 ? 'COMPLETED' : 'OBSERVING');
    }

    expect(service.projection.outcome.status).toBe('FINAL');
    expect(service.projection.outcome.outcome).toBe('INCONCLUSIVE');
    const finalReasonIds = [...service.projection.outcome.reasonIds];
    service.finalLeave('SEAT_A', 'session-a');
    expect([...service.projection.outcome.reasonIds]).toEqual(finalReasonIds);
  });

  it('deduplicates commands, rejects stale revisions and enforces two capacity per day', () => {
    const service = createService();
    startObserving(service);
    const hypothesisId = nextCommandId();
    const createHypothesis = command(
      'notebook.hypothesis.create',
      service.projection.revision,
      { text: 'Water may support the guild.', tags: ['water-supports-guild'] },
      hypothesisId,
    );

    const first = service.execute('SEAT_A', createHypothesis);
    const duplicate = service.execute('SEAT_A', createHypothesis);
    expect(duplicate.response).toEqual(first.response);
    expect(duplicate.projection).toBeUndefined();
    expect(service.projection.notebook.hypotheses.size).toBe(1);

    const reused = service.execute(
      'SEAT_A',
      command(
        'notebook.hypothesis.create',
        service.projection.revision,
        { text: 'A different hypothesis.', tags: [] },
        hypothesisId,
      ),
    );
    expect(errorCode(reused)).toBe('COMMAND_ID_REUSED');

    const stale = service.execute(
      'SEAT_A',
      command('notebook.hypothesis.create', service.projection.revision - 1, {
        text: 'A stale hypothesis.',
        tags: [],
      }),
    );
    expect(errorCode(stale)).toBe('STALE_REVISION');

    for (const [index, typeId] of [
      'intervention.environment.irrigate-patch',
      'intervention.environment.shade-patch',
    ].entries()) {
      expect(
        execute(service, 'SEAT_A', 'intervention.propose', {
          interventionId: `intervention.instance.${index}`,
          typeId,
          targetId: 'cell.study01.c0-r0',
          parameters: {},
        }).accepted,
      ).toBe(true);
    }
    expect(service.projection.participants.get('SEAT_A')?.capacityRemaining).toBe(0);
    const overCapacity = execute(service, 'SEAT_A', 'intervention.propose', {
      interventionId: 'intervention.instance.third',
      typeId: 'intervention.environment.irrigate-patch',
      targetId: 'cell.study01.c0-r0',
      parameters: {},
    });
    expect(errorCode(overCapacity)).toBe('CAPACITY_EXCEEDED');

    expect(
      execute(service, 'SEAT_A', 'intervention.cancel', {
        interventionId: 'intervention.instance.0',
      }).accepted,
    ).toBe(true);
    expect(service.projection.participants.get('SEAT_A')?.capacityRemaining).toBe(1);
  });

  it('maps the sealed intervention union to core-accepted interventions', () => {
    const runtimeStudy = contentBundle().runtime.studies['study.jp-paddy.living-paddy'];
    if (runtimeStudy === undefined) throw new Error('Missing fixture study.');
    const definitionFor = (
      typeId: RuntimeStudyDefinition['interventions'][number]['id'],
    ): RuntimeStudyDefinition['interventions'][number] => {
      const definition = runtimeStudy.interventions.find((candidate) => candidate.id === typeId);
      if (definition === undefined) throw new Error(`Missing fixture intervention ${typeId}.`);
      return definition;
    };
    const inputs: readonly AcceptedInterventionMappingInput[] = [
      {
        seatId: 'SEAT_A',
        proposal: interventionProposalPayloadSchema.parse({
          interventionId: 'intervention.fixture.hex',
          typeId: 'intervention.environment.irrigate-patch',
          targetId: 'cell.study01.c0-r0',
          parameters: {},
        }),
        definition: definitionFor('intervention.environment.irrigate-patch'),
      },
      {
        seatId: 'SEAT_A',
        proposal: interventionProposalPayloadSchema.parse({
          interventionId: 'intervention.fixture.world',
          typeId: 'intervention.environment.no-intervention',
          targetId: 'world',
          parameters: {},
        }),
        definition: definitionFor('intervention.environment.no-intervention'),
      },
      {
        seatId: 'SEAT_B',
        proposal: interventionProposalPayloadSchema.parse({
          interventionId: 'intervention.fixture.relocate',
          typeId: 'intervention.biological.relocate-cluster',
          targetId: 'group.study01.chironomid',
          parameters: { destinationCellId: 'cell.study01.c2-r0' },
        }),
        definition: definitionFor('intervention.biological.relocate-cluster'),
      },
    ];

    const mapped = mapAcceptedInterventions(inputs);
    expect(mapped).toEqual([
      {
        seatId: 'SEAT_A',
        interventionId: 'intervention.fixture.hex',
        interventionTypeId: 'intervention.environment.irrigate-patch',
        targetCellId: 'cell.study01.c0-r0',
        parameters: [],
      },
      {
        seatId: 'SEAT_A',
        interventionId: 'intervention.fixture.world',
        interventionTypeId: 'intervention.environment.no-intervention',
        parameters: [],
      },
      {
        seatId: 'SEAT_B',
        interventionId: 'intervention.fixture.relocate',
        interventionTypeId: 'intervention.biological.relocate-cluster',
        targetGroupId: 'group.study01.chironomid',
        destinationCellId: 'cell.study01.c2-r0',
        parameters: [],
      },
    ]);
    expect(() =>
      resolveDay(
        createSimulation(
          runtimeStudy.simulationContent,
          runtimeStudy.initialWorld,
          '0123456789abcdef0123456789abcdef',
        ),
        mapped,
      ),
    ).not.toThrow();
  });

  it('serializes concurrent role and advance commands without double resolution', () => {
    const resolve = vi.fn(resolveDay);
    const seatLocked = vi.fn(() => true);
    const service = createService({ onSecondSeatRoleLocked: seatLocked, resolve });
    joinBoth(service);
    const sharedRevision = service.projection.revision;
    const environmentalA = command('session.role.select', sharedRevision, {
      role: 'ENVIRONMENTAL',
    });
    const environmentalB = command('session.role.select', sharedRevision, {
      role: 'ENVIRONMENTAL',
    });

    expect(service.execute('SEAT_A', environmentalA).accepted).toBe(true);
    expect(errorCode(service.execute('SEAT_B', environmentalB))).toBe('ROLE_TAKEN');
    expect(execute(service, 'SEAT_B', 'session.role.select', { role: 'BIOLOGICAL' }).accepted).toBe(
      true,
    );
    expect(seatLocked).toHaveBeenCalledOnce();
    expect(execute(service, 'SEAT_A', 'session.ready.set', { ready: true }).accepted).toBe(true);
    expect(execute(service, 'SEAT_B', 'session.ready.set', { ready: true }).accepted).toBe(true);

    const advanceRevision = service.projection.revision;
    const advanceA = command('day.advance.setReady', advanceRevision, { ready: true });
    const advanceB = command('day.advance.setReady', advanceRevision, { ready: true });
    expect(service.execute('SEAT_A', advanceA).accepted).toBe(true);
    expect(errorCode(service.execute('SEAT_B', advanceB))).toBe('STALE_REVISION');
    expect(resolve).not.toHaveBeenCalled();
    expect(execute(service, 'SEAT_B', 'day.advance.setReady', { ready: true }).accepted).toBe(true);
    expect(resolve).toHaveBeenCalledOnce();
    expect(service.phase).toBe('WATCHING');
  });

  it('rolls back the full state and returns a generic error when resolution fails', () => {
    const service = createService({
      resolve: () => {
        throw new Error(`resolver leaked ${HELD_SCIENTIFIC_NAME}`);
      },
    });
    startObserving(service);
    expect(execute(service, 'SEAT_A', 'day.advance.setReady', { ready: true }).accepted).toBe(true);
    const before = JSON.stringify(service.projection.toJSON());
    const failed = execute(service, 'SEAT_B', 'day.advance.setReady', { ready: true });

    expect(errorCode(failed)).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(failed)).not.toContain(HELD_SCIENTIFIC_NAME);
    expect(JSON.stringify(service.projection.toJSON())).toBe(before);
    expect(service.phase).toBe('OBSERVING');
    expect(service.projection.day).toBe(1);
    expect(errorCode(execute(service, 'SEAT_A', 'day.advance.setReady', { ready: false }))).toBe(
      'INTERNAL_ERROR',
    );
    expect(JSON.stringify(service.projection.toJSON())).toBe(before);
  });

  it('builds complete encoded role views without cross-role or HOLD identity leakage', () => {
    const service = createService({ resolve: resolverWithObservations });
    const roomState = service.projection;
    const environmentalRoot = roomState.environmentalPrivate;
    const biologicalRoot = roomState.biologicalPrivate;
    startObserving(service);
    advanceToWatching(service);
    commitProjection(roomState, service.projection);
    expect(roomState.environmentalPrivate).toBe(environmentalRoot);
    expect(roomState.biologicalPrivate).toBe(biologicalRoot);
    const state = roomState;

    expect(state.study.entityCatalog.size).toBe(2);
    expect(
      state.study.entityCatalog.get('organism.jp-paddy.chironomid-proxy')?.scientificName,
    ).toBeUndefined();
    expect(state.study.sources.size).toBe(2);
    expect(state.study.interventionCatalog.size).toBe(8);
    expect(state.publicWorld.cells.size).toBe(49);
    expect(state.publicWorld.cells.get('cell.study01.c6-r6')?.coordinate.toJSON()).toEqual({
      column: 6,
      row: 6,
    });
    expect(
      state.publicWorld.cells.get('cell.study01.c1-r0')?.visibleEntityGroups[0]?.toJSON(),
    ).toEqual({
      groupId: 'group.study01.chironomid',
      contentId: 'organism.jp-paddy.chironomid-proxy',
    });
    expect(
      state.playback.events.some((event) => event.actorGroupId === 'group.study01.chironomid'),
    ).toBe(true);

    const { ENVIRONMENTAL: environmental, BIOLOGICAL: biological } = encodedRoleViews(state);
    const environmentalJson = JSON.stringify(environmental.decoded.toJSON());
    const biologicalJson = JSON.stringify(biological.decoded.toJSON());
    expect(environmental.decoded.environmentalPrivate).toBeDefined();
    expect(environmental.decoded.biologicalPrivate).toBeUndefined();
    expect(biological.decoded.biologicalPrivate).toBeDefined();
    expect(biological.decoded.environmentalPrivate).toBeUndefined();
    expect(environmentalJson).toContain(ENVIRONMENTAL_REPORT_TEXT);
    expect(environmentalJson).not.toContain(BIOLOGICAL_REPORT_TEXT);
    expect(biologicalJson).toContain(BIOLOGICAL_REPORT_TEXT);
    expect(biologicalJson).not.toContain(ENVIRONMENTAL_REPORT_TEXT);
    expect(bytesContain(environmental.bytes, BIOLOGICAL_REPORT_TEXT)).toBe(false);
    expect(bytesContain(biological.bytes, ENVIRONMENTAL_REPORT_TEXT)).toBe(false);
    for (const encoded of [environmental, biological]) {
      expect(bytesContain(encoded.bytes, HELD_SCIENTIFIC_NAME)).toBe(false);
      expect(bytesContain(encoded.bytes, 'taxon.jp-paddy.chironomid-guild')).toBe(false);
      expect(JSON.stringify(encoded.decoded.toJSON())).not.toContain(HELD_SCIENTIFIC_NAME);
    }
  });

  it('preserves seat, role and projection across reconnect and applies final-leave policy', () => {
    const service = createService({ resolve: resolverWithObservations });
    startObserving(service);
    advanceToWatching(service);
    const privateBefore = service.projection.environmentalPrivate?.toJSON();

    service.markDropped('SEAT_A', 'session-a');
    expect(service.phase).toBe('WATCHING');
    expect(service.projection.peerPresence).toBe('PAUSED_PEER_ABSENT');
    expect(service.projection.participants.get('SEAT_A')?.connection).toBe('RECONNECTING');
    const pausedCommand = execute(service, 'SEAT_B', 'watch.complete', {
      playbackId: service.playbackId,
    });
    expect(errorCode(pausedCommand)).toBe('PEER_ABSENT');

    service.markReconnected('SEAT_A', 'session-a');
    expect(service.roleForSeat('SEAT_A')).toBe('ENVIRONMENTAL');
    expect(service.projection.environmentalPrivate?.toJSON()).toEqual(privateBefore);
    expect(service.projection.peerPresence).toBe('ACTIVE');

    const beforeTerminationRevision = service.projection.revision;
    const terminated = service.finalLeave('SEAT_A', 'session-a');
    expect(terminated).toMatchObject({ terminated: true, releasedUnassignedSecondSeat: false });
    expect(terminated.projection.revision).toBe(beforeTerminationRevision + 1);
    expect(service.phase).toBe('COMPLETED');
    expect(service.projection.outcome.toJSON()).toMatchObject({
      status: 'FINAL',
      outcome: 'INCONCLUSIVE',
      reasonIds: ['reason.session.observer-left'],
    });

    const waiting = createService();
    joinBoth(waiting);
    const released = waiting.finalLeave('SEAT_B', 'session-b');
    expect(released).toMatchObject({ terminated: false, releasedUnassignedSecondSeat: true });
    expect(waiting.phase).toBe('WAITING');
    expect(waiting.projection.participants.has('SEAT_B')).toBe(false);

    const roleBound = createService();
    joinBoth(roleBound);
    expect(
      execute(roleBound, 'SEAT_B', 'session.role.select', { role: 'BIOLOGICAL' }).accepted,
    ).toBe(true);
    const beforeRoleBoundLeaveRevision = roleBound.projection.revision;
    const roleBoundLeave = roleBound.finalLeave('SEAT_B', 'session-b');
    expect(roleBoundLeave).toMatchObject({
      terminated: true,
      releasedUnassignedSecondSeat: false,
    });
    expect(roleBoundLeave.projection.revision).toBe(beforeRoleBoundLeaveRevision + 1);
  });
});

type TransportClient = Parameters<TerrariumRoom['onAuth']>[0];

class TestTerrariumRoom extends TerrariumRoom {
  readonly reconnectionSeconds: Array<number | 'manual'> = [];
  lockCalled = false;

  override allowReconnection(previousClient: Client, seconds: number | 'manual') {
    this.reconnectionSeconds.push(seconds);
    return new Deferred<Client>();
  }

  override async lock(): Promise<void> {
    this.lockCalled = true;
  }
}

function transportClient(sessionId: string) {
  const sent: Array<{ type: string | number; message: unknown }> = [];
  const value = {
    sessionId,
    userData: undefined,
    send: (type: string | number, message: unknown) => sent.push({ type, message }),
  };
  return {
    client: value as unknown as TransportClient,
    sent,
  };
}

const TRANSPORT_EXPERIMENT_ID = 'experiment-room-adapter';

function lifecyclePort(
  releaseUnoccupiedSecondSeat: () => boolean = () => true,
): LiveExperimentLifecyclePort {
  return {
    markSecondSeatOccupied: vi.fn(() => true),
    releaseUnoccupiedSecondSeat: vi.fn(releaseUnoccupiedSecondSeat),
    removeExperiment: vi.fn(() => true),
  };
}

function createTransportRoom(lifecycle: LiveExperimentLifecyclePort): TestTerrariumRoom {
  const room = new TestTerrariumRoom({
    bundle: contentBundle(),
    lifecycle,
    mapAcceptedInterventions,
    createSeed: () => '0123456789abcdef0123456789abcdef',
  });
  room.onCreate({
    protocolVersion: 1,
    engineContractVersion: 1,
    contentHash: CONTENT_HASH,
    studyId: 'study.jp-paddy.living-paddy',
    seatId: 'SEAT_A',
    experimentId: TRANSPORT_EXPERIMENT_ID,
  });
  return room;
}

function authenticateAndJoin(room: TestTerrariumRoom, sessionId: string, seatId: SeatId) {
  const transport = transportClient(sessionId);
  expect(
    room.onAuth(transport.client, {
      protocolVersion: 1,
      engineContractVersion: 1,
      contentHash: CONTENT_HASH,
      studyId: 'study.jp-paddy.living-paddy',
      seatId,
      experimentId: TRANSPORT_EXPERIMENT_ID,
    }),
  ).toBe(true);
  room.onJoin(transport.client);
  return transport;
}

describe('TerrariumRoom transport lifecycle', () => {
  it('uses the locked 120-second reconnection API and removes a finally-ended experiment', async () => {
    const lifecycle = lifecyclePort();
    const room = createTransportRoom(lifecycle);
    const { client } = authenticateAndJoin(room, 'session-a', 'SEAT_A');

    room.onDrop(client);
    expect(room.reconnectionSeconds).toEqual([120]);
    expect(room.state.participants.get('SEAT_A')?.connection).toBe('RECONNECTING');
    room.onReconnect(client);
    expect(room.state.participants.get('SEAT_A')?.connection).toBe('CONNECTED');
    expect(client.userData).toEqual({ seatId: 'SEAT_A' });

    await room.onLeave(client);
    expect(room.lockCalled).toBe(true);
    expect(lifecycle.releaseUnoccupiedSecondSeat).not.toHaveBeenCalled();
    expect(lifecycle.removeExperiment).toHaveBeenCalledWith(TRANSPORT_EXPERIMENT_ID);
    expect(room.state.phase).toBe('COMPLETED');
  });

  it('releases an unassigned SEAT_B without locking or removing the experiment', async () => {
    const lifecycle = lifecyclePort();
    const room = createTransportRoom(lifecycle);
    authenticateAndJoin(room, 'session-a', 'SEAT_A');
    const { client } = authenticateAndJoin(room, 'session-b', 'SEAT_B');

    await room.onLeave(client);

    expect(lifecycle.releaseUnoccupiedSecondSeat).toHaveBeenCalledOnce();
    expect(lifecycle.releaseUnoccupiedSecondSeat).toHaveBeenCalledWith(TRANSPORT_EXPERIMENT_ID);
    expect(lifecycle.removeExperiment).not.toHaveBeenCalled();
    expect(room.lockCalled).toBe(false);
    expect(room.state.phase).toBe('WAITING');
    expect(room.state.participants.has('SEAT_B')).toBe(false);
  });

  it('surfaces an unoccupied-seat release mismatch without locking or removing the experiment', async () => {
    const lifecycle = lifecyclePort(() => false);
    const room = createTransportRoom(lifecycle);
    authenticateAndJoin(room, 'session-a', 'SEAT_A');
    const { client } = authenticateAndJoin(room, 'session-b', 'SEAT_B');

    await expect(room.onLeave(client)).rejects.toThrow('out of sync');
    expect(lifecycle.releaseUnoccupiedSecondSeat).toHaveBeenCalledWith(TRANSPORT_EXPERIMENT_ID);
    expect(lifecycle.removeExperiment).not.toHaveBeenCalled();
    expect(room.lockCalled).toBe(false);
    expect(room.state.participants.has('SEAT_B')).toBe(false);
  });
});
