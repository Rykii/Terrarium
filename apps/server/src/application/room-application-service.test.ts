import { Decoder, Encoder, type StateView } from '@colyseus/schema';
import type { CompiledContentBundle, RuntimeStudyDefinition } from '@terrarium/game-content';
import {
  PROTOCOL_VERSION,
  TerrariumRoomState,
  bindStateViewRole,
  clientCommandSchema,
  createUnassignedStateView,
  getStateViewRole,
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
} from '@terrarium/simulation-core';
import { describe, expect, it, vi } from 'vitest';

import {
  RoomApplicationService,
  type AcceptedInterventionMappingInput,
  type RoomApplicationServiceOptions,
} from './room-application-service.js';
import { ProjectionBuilder, commitProjection } from '../projections/index.js';
import { TerrariumRoom, type LiveExperimentLifecyclePort } from '../rooms/index.js';

const CONTENT_HASH = 'a'.repeat(64);
const HELD_SCIENTIFIC_NAME = 'Chironomus secretus';
const ENVIRONMENTAL_REPORT_TEXT = 'Environmental water pattern is falling.';
const BIOLOGICAL_REPORT_TEXT = 'Paddy midge guild shows a rising population trend.';

const GUILD_OBSERVATION_TRIGGER = {
  kind: 'COMPARE',
  operator: 'GTE',
  left: {
    kind: 'POPULATION',
    contentId: 'organism.jp-paddy.chironomid-proxy',
  },
  right: {
    kind: 'CONSTANT',
    quantity: createFixedPoint(0, 'population_milli'),
  },
} as const;

const WATER_OBSERVATION_TRIGGER = {
  kind: 'COMPARE',
  operator: 'GTE',
  left: {
    kind: 'ENVIRONMENT',
    variableId: 'environment.study01.water',
    scope: 'WORLD_AVERAGE',
  },
  right: { kind: 'CONSTANT', quantity: createFixedPoint(0, 'ratio') },
} as const;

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
    observations: [
      {
        observationId: 'observation.study01.guild-trend',
        role: 'BIOLOGICAL',
        signalId: 'signal.study01.guild-population',
        trigger: GUILD_OBSERVATION_TRIGGER,
        cooldownDays: 0,
      },
      {
        observationId: 'observation.study01.water-trend',
        role: 'ENVIRONMENTAL',
        signalId: 'signal.study01.water-trend',
        trigger: WATER_OBSERVATION_TRIGGER,
        cooldownDays: 0,
      },
    ],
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
        trigger: WATER_OBSERVATION_TRIGGER,
        salience: 500,
        cooldownDays: 0,
        signalId: 'signal.study01.water-trend',
        presentation: {
          qualitativeText: `Unsafe authored text: ${HELD_SCIENTIFIC_NAME}`,
          trend: 'FALLING',
          precision: 'BANDED',
        },
        publicClaimIds: ['claim.science.rice'],
      },
      {
        id: 'observation.study01.guild-trend',
        role: 'BIOLOGICAL',
        trigger: GUILD_OBSERVATION_TRIGGER,
        salience: 500,
        cooldownDays: 0,
        signalId: 'signal.study01.guild-population',
        presentation: {
          qualitativeText: `Unsafe authored text: ${HELD_SCIENTIFIC_NAME}`,
          trend: 'RISING',
          precision: 'QUALITATIVE',
        },
        publicClaimIds: ['claim.science.midge-guild'],
      },
    ],
    evidenceRules: [
      {
        id: 'evidence-rule.study01.guild-observed',
        hypothesisTag: 'guild-observed',
        signalIds: ['signal.study01.guild-population'],
        abstractionIds: ['abstraction.study01.water-guild'],
        outcome: 'STRONGLY_SUPPORTED',
        minimumIndependentSignals: 1,
      },
      {
        id: 'evidence-rule.study01.water-supports-guild',
        hypothesisTag: 'water-supports-guild',
        signalIds: ['signal.study01.guild-population', 'signal.study01.water-trend'],
        abstractionIds: ['abstraction.study01.shared-system', 'abstraction.study01.water-guild'],
        outcome: 'SUPPORTED',
        minimumIndependentSignals: 2,
      },
    ],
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
          interactionIds: ['interaction.study01.shared-system', 'interaction.study01.water-guild'],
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
          interactionIds: ['interaction.study01.shared-system', 'interaction.study01.water-guild'],
        },
      },
      interactions: [
        {
          id: 'interaction.study01.shared-system',
          actorContentId: 'organism.jp-paddy.rice',
          targetContentId: 'organism.jp-paddy.chironomid-proxy',
          kind: 'HABITAT_DEPENDENCY',
          evidenceClaimIds: ['claim.science.rice'],
          rule: {
            trigger: { kind: 'ALWAYS' },
            effect: [
              {
                kind: 'CHANGE_POPULATION',
                contentId: 'organism.jp-paddy.chironomid-proxy',
                target: 'ALL_GROUPS',
                delta: createFixedPoint(1, 'population_milli'),
              },
            ],
            delayDays: 0,
            priority: 1,
          },
          abstractionId: 'abstraction.study01.shared-system',
        },
        {
          id: 'interaction.study01.water-guild',
          actorContentId: 'organism.jp-paddy.rice',
          targetContentId: 'organism.jp-paddy.chironomid-proxy',
          kind: 'HABITAT_DEPENDENCY',
          evidenceClaimIds: ['claim.science.midge-guild'],
          rule: {
            trigger: { kind: 'ALWAYS' },
            effect: [
              {
                kind: 'CHANGE_POPULATION',
                contentId: 'organism.jp-paddy.chironomid-proxy',
                target: 'ALL_GROUPS',
                delta: createFixedPoint(1, 'population_milli'),
              },
            ],
            delayDays: 0,
            priority: 2,
          },
          abstractionId: 'abstraction.study01.water-guild',
        },
      ],
      studies: { 'study.jp-paddy.living-paddy': runtimeStudy },
      abstractions: {
        'abstraction.study01.audit-only': {
          id: 'abstraction.study01.audit-only',
          evidenceClaimIds: ['claim.science.rice'],
          evidence: 'Audit-only evidence.',
          model: 'Audit-only model.',
          abstraction: 'Must not be discovered without a matching evidence rule.',
          confidence: 'HIGH',
          parameterClass: 'GAMEPLAY_ONLY',
        },
        'abstraction.study01.shared-system': {
          id: 'abstraction.study01.shared-system',
          evidenceClaimIds: ['claim.science.rice'],
          evidence: 'Shared environmental and biological evidence.',
          model: 'The modeled paddy links water and organisms.',
          abstraction: 'Daily signals compress continuous ecological processes.',
          confidence: 'MEDIUM',
          parameterClass: 'GAMEPLAY_ONLY',
        },
        'abstraction.study01.water-guild': {
          id: 'abstraction.study01.water-guild',
          evidenceClaimIds: ['claim.science.midge-guild'],
          evidence: 'The paddy guild responds to habitat conditions.',
          model: 'Water retention supports the modeled guild.',
          abstraction: 'Population change is aggregated by day.',
          confidence: 'MEDIUM',
          parameterClass: 'GAMEPLAY_ONLY',
        },
      },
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
      abstractionIds: [
        'abstraction.study01.audit-only',
        'abstraction.study01.shared-system',
        'abstraction.study01.water-guild',
      ],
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

function privateObservationIds(service: RoomApplicationService) {
  const environmental = service.projection.environmentalPrivate?.readings[0]?.observationId;
  const biological = service.projection.biologicalPrivate?.observations[0]?.observationId;
  if (environmental === undefined || biological === undefined) {
    throw new Error('Expected both role-private observation reports.');
  }
  return { environmental, biological };
}

function hypothesisStatus(service: RoomApplicationService, text: string) {
  return [...service.projection.notebook.hypotheses.values()].find(
    (hypothesis) => hypothesis.text === text,
  )?.status;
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

  it('keeps only rendered observation evidence traces outside both wire views', () => {
    const bundle = contentBundle();
    const runtimeStudy = bundle.runtime.studies['study.jp-paddy.living-paddy'];
    if (runtimeStudy === undefined) throw new Error('Missing fixture study.');
    const resolved = resolveDay(
      createSimulation(
        runtimeStudy.simulationContent,
        runtimeStudy.initialWorld,
        '0123456789abcdef0123456789abcdef',
      ),
      [],
    );
    const rejectedCandidates: readonly DomainEvent[] = [
      {
        eventId: 'd1-s14-n900',
        eventHash: 'b'.repeat(64),
        day: 1,
        stage: 'OBSERVATION_DERIVATION',
        ordinal: 900,
        kind: 'OBSERVATION_CANDIDATE',
        visibility: 'ROLE_CANDIDATE',
        payload: {
          role: 'ENVIRONMENTAL',
          signalId: 'signal.study01.guild-population',
        },
      },
      {
        eventId: 'd1-s14-n901',
        eventHash: 'c'.repeat(64),
        day: 1,
        stage: 'OBSERVATION_DERIVATION',
        ordinal: 901,
        kind: 'OBSERVATION_CANDIDATE',
        visibility: 'ROLE_CANDIDATE',
        payload: { role: 'ENVIRONMENTAL', signalId: 'signal.study01.unknown' },
      },
      {
        eventId: 'd1-s14-n902',
        eventHash: 'd'.repeat(64),
        day: 1,
        stage: 'OBSERVATION_DERIVATION',
        ordinal: 902,
        kind: 'OBSERVATION_CANDIDATE',
        visibility: 'INTERNAL',
        payload: { role: 'ENVIRONMENTAL', signalId: 'signal.study01.water-trend' },
      },
    ];
    const result: ResolveDayResult = {
      ...resolved,
      events: [...resolved.events, ...rejectedCandidates],
    };

    const artifacts = new ProjectionBuilder(bundle).buildResolutionArtifacts(result);
    expect(
      [...artifacts.observationEvidenceTrace]
        .map(({ observationId, signalId }) => ({ observationId, signalId }))
        .sort((left, right) => left.observationId.localeCompare(right.observationId)),
    ).toEqual(
      [
        ...artifacts.environmentalReadings.map(({ observationId }) => ({
          observationId,
          signalId: 'signal.study01.water-trend',
        })),
        ...artifacts.biologicalObservations.map(({ observationId }) => ({
          observationId,
          signalId: 'signal.study01.guild-population',
        })),
      ].sort((left, right) => left.observationId.localeCompare(right.observationId)),
    );
    expect(
      artifacts.observationEvidenceTrace.map(({ observationId }) => observationId),
    ).not.toEqual(expect.arrayContaining(['d1-s14-n900', 'd1-s14-n901', 'd1-s14-n902']));

    const service = createService({ bundle });
    startObserving(service);
    advanceToWatching(service);
    const serialized = JSON.stringify(service.projection.toJSON());
    expect(serialized).not.toContain('signal.study01.water-trend');
    expect(serialized).not.toContain('signal.study01.guild-population');
  });

  it('discovers canonical relationships for create-before-share with thresholds and exact tags', () => {
    const service = createService();
    startObserving(service);
    const waterHypothesis = 'Water and guild signals may support one relationship.';
    const guildHypothesis = 'The guild signal may strongly support its relationship.';
    const mismatchedHypothesis = 'A prefix-like tag must not match.';
    for (const [text, tags] of [
      [waterHypothesis, ['water-supports-guild']],
      [guildHypothesis, ['guild-observed']],
      [mismatchedHypothesis, ['guild-observed-extra']],
    ] as const) {
      expect(
        execute(service, 'SEAT_A', 'notebook.hypothesis.create', { text, tags }).accepted,
      ).toBe(true);
    }
    advanceToWatching(service);
    completePlayback(service);
    const observationIds = privateObservationIds(service);

    const beforeCrossRoleShare = service.projection.revision;
    const crossRoleShare = execute(service, 'SEAT_B', 'notebook.observation.share', {
      observationId: observationIds.environmental,
    });
    expect(errorCode(crossRoleShare)).toBe('CONTENT_NOT_VISIBLE');
    expect(service.projection.revision).toBe(beforeCrossRoleShare);

    expect(
      execute(service, 'SEAT_A', 'notebook.observation.share', {
        observationId: observationIds.environmental,
      }).accepted,
    ).toBe(true);
    expect(hypothesisStatus(service, waterHypothesis)).toBe('INSUFFICIENT');
    expect(hypothesisStatus(service, guildHypothesis)).toBe('INSUFFICIENT');
    expect([...service.projection.notebook.discoveredRelationshipIds]).toEqual([]);

    const biologicalShare = command(
      'notebook.observation.share',
      service.projection.revision,
      { observationId: observationIds.biological },
      nextCommandId(),
    );
    const shared = service.execute('SEAT_B', biologicalShare);
    const revisionAfterShare = service.projection.revision;
    const duplicateReplay = service.execute('SEAT_B', biologicalShare);
    const repeatedShare = execute(service, 'SEAT_B', 'notebook.observation.share', {
      observationId: observationIds.biological,
    });
    expect(shared.accepted).toBe(true);
    expect(duplicateReplay.response).toEqual(shared.response);
    expect(duplicateReplay.projection).toBeUndefined();
    expect(repeatedShare.accepted).toBe(true);
    expect(repeatedShare.projection).toBeUndefined();
    expect(service.projection.revision).toBe(revisionAfterShare);
    expect(hypothesisStatus(service, waterHypothesis)).toBe('SUPPORTED');
    expect(hypothesisStatus(service, guildHypothesis)).toBe('STRONGLY_SUPPORTED');
    expect(hypothesisStatus(service, mismatchedHypothesis)).toBe('INSUFFICIENT');
    expect([...service.projection.notebook.discoveredRelationshipIds]).toEqual([
      'abstraction.study01.shared-system',
      'abstraction.study01.water-guild',
    ]);
    expect([...service.projection.notebook.discoveredRelationshipIds]).not.toContain(
      'abstraction.study01.audit-only',
    );
  });

  it('evaluates share-before-create and carries only traceable abstractions to the final outcome', () => {
    const bundle = contentBundle();
    const service = createService({ bundle });
    startObserving(service);
    advanceToWatching(service);
    completePlayback(service);
    const observationIds = privateObservationIds(service);

    expect(
      execute(service, 'SEAT_B', 'notebook.observation.share', {
        observationId: observationIds.biological,
      }).accepted,
    ).toBe(true);
    expect(
      execute(service, 'SEAT_A', 'notebook.observation.share', {
        observationId: observationIds.environmental,
      }).accepted,
    ).toBe(true);
    expect([...service.projection.notebook.discoveredRelationshipIds]).toEqual([]);

    const text = 'Shared signals may reveal the water-guild relationship.';
    expect(
      execute(service, 'SEAT_B', 'notebook.hypothesis.create', {
        text,
        tags: ['water-supports-guild'],
      }).accepted,
    ).toBe(true);
    expect(hypothesisStatus(service, text)).toBe('SUPPORTED');
    const evidenceRule = bundle.runtime.studies['study.jp-paddy.living-paddy']?.evidenceRules.find(
      (candidate) => candidate.hypothesisTag === 'water-supports-guild',
    );
    if (evidenceRule === undefined) throw new Error('Missing fixture evidence rule.');
    expect([...service.projection.notebook.discoveredRelationshipIds]).toEqual(
      [...evidenceRule.abstractionIds].sort(),
    );

    continueReflection(service);
    for (let remainingDays = 2; remainingDays <= 3; remainingDays += 1) {
      advanceToWatching(service);
      completePlayback(service);
      continueReflection(service);
    }
    expect(service.phase).toBe('COMPLETED');
    expect([...service.projection.outcome.abstractionIds]).toEqual(
      [...evidenceRule.abstractionIds].sort(),
    );
    expect([...service.projection.outcome.abstractionIds]).not.toContain(
      'abstraction.study01.audit-only',
    );
    expect([...service.projection.outcome.reasonIds]).not.toEqual([]);
    expect([...service.projection.outcome.sourceIds]).not.toEqual([]);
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
    const service = createService();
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
      expect(bytesContain(encoded.bytes, 'signal.study01.water-trend')).toBe(false);
      expect(bytesContain(encoded.bytes, 'signal.study01.guild-population')).toBe(false);
      expect(bytesContain(encoded.bytes, HELD_SCIENTIFIC_NAME)).toBe(false);
      expect(bytesContain(encoded.bytes, 'taxon.jp-paddy.chironomid-guild')).toBe(false);
      expect(JSON.stringify(encoded.decoded.toJSON())).not.toContain(HELD_SCIENTIFIC_NAME);
    }
  });

  it('preserves seat, role and projection across reconnect and applies final-leave policy', () => {
    const service = createService();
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

  dispatch(client: TransportClient, input: ClientCommand): void {
    const internals = this as unknown as {
      onMessageEvents: {
        emit(type: string, client: TransportClient, message: unknown): void;
      };
    };
    internals.onMessageEvents.emit(input.type, client, input.command);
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

function dispatchRoomCommand(
  room: TestTerrariumRoom,
  client: TransportClient,
  type: ClientMessageType,
  payload: unknown,
): void {
  room.dispatch(client, command(type, room.state.revision, payload));
}

function transferredReconnectClient(previousClient: TransportClient): TransportClient {
  const userData = previousClient.userData;
  const view = previousClient.view;
  if (userData === undefined || view === undefined) {
    throw new Error('The previous client is missing reconnect state.');
  }
  const { client } = transportClient(previousClient.sessionId);
  client.userData = userData;
  client.view = view;
  return client;
}

function decodeViewPatch(
  encoder: Encoder<TerrariumRoomState>,
  view: StateView,
  decoder: Decoder<TerrariumRoomState>,
): Uint8Array {
  const iterator = { offset: 0 };
  encoder.encode(iterator);
  const bytes = encoder.encodeView(view, iterator.offset, iterator);
  decoder.decode(bytes);
  encoder.discardChanges();
  return bytes;
}

describe('TerrariumRoom transport lifecycle', () => {
  it('reuses the transferred role view without duplicating private reports across reconnects', () => {
    const room = createTransportRoom(lifecyclePort());
    const { client: environmentalClient } = authenticateAndJoin(room, 'session-a', 'SEAT_A');
    const { client: biologicalClient } = authenticateAndJoin(room, 'session-b', 'SEAT_B');
    const initialEnvironmentalView = environmentalClient.view;
    if (initialEnvironmentalView === undefined) throw new Error('Missing initial client view.');
    expect(getStateViewRole(initialEnvironmentalView, room.state)).toBeUndefined();
    const encoder = new Encoder(room.state);

    dispatchRoomCommand(room, environmentalClient, 'session.role.select', {
      role: 'ENVIRONMENTAL',
    });
    dispatchRoomCommand(room, biologicalClient, 'session.role.select', { role: 'BIOLOGICAL' });
    dispatchRoomCommand(room, environmentalClient, 'session.ready.set', { ready: true });
    dispatchRoomCommand(room, biologicalClient, 'session.ready.set', { ready: true });
    dispatchRoomCommand(room, environmentalClient, 'day.advance.setReady', { ready: true });
    dispatchRoomCommand(room, biologicalClient, 'day.advance.setReady', { ready: true });
    expect(room.state.phase).toBe('WATCHING');

    const retainedView = environmentalClient.view;
    const biologicalView = biologicalClient.view;
    if (retainedView === undefined || biologicalView === undefined) {
      throw new Error('Missing selected-role StateView.');
    }
    expect(getStateViewRole(retainedView, room.state)).toBe('ENVIRONMENTAL');
    expect(getStateViewRole(biologicalView, room.state)).toBe('BIOLOGICAL');

    const environmentalState = new TerrariumRoomState();
    const environmentalDecoder = new Decoder(environmentalState);
    const biologicalState = new TerrariumRoomState();
    const biologicalDecoder = new Decoder(biologicalState);
    const initialShared = { offset: 0 };
    encoder.encodeAll(initialShared);
    environmentalDecoder.decode(
      encoder.encodeAllView(retainedView, initialShared.offset, { offset: initialShared.offset }),
    );
    biologicalDecoder.decode(
      encoder.encodeAllView(biologicalView, initialShared.offset, { offset: initialShared.offset }),
    );
    encoder.discardChanges();
    const deliveredViewChanges = { offset: 0 };
    encoder.encode(deliveredViewChanges);
    encoder.encodeView(retainedView, deliveredViewChanges.offset, deliveredViewChanges);
    encoder.encodeView(biologicalView, deliveredViewChanges.offset, deliveredViewChanges);
    encoder.discardChanges();
    const privateBeforeReconnect = environmentalState.environmentalPrivate?.toJSON();
    const serverReportsBeforeDrop = room.state.environmentalPrivate?.readings;
    const firstServerReportBeforeDrop = serverReportsBeforeDrop?.[0];
    expect(privateBeforeReconnect?.readings.length).toBeGreaterThan(0);
    expect(environmentalState.biologicalPrivate).toBeUndefined();
    expect(biologicalState.biologicalPrivate).toBeDefined();
    expect(biologicalState.environmentalPrivate).toBeUndefined();

    room.onDrop(environmentalClient);
    expect(room.state.participants.get('SEAT_A')?.connection).toBe('RECONNECTING');
    expect(room.state.revision).toBe(environmentalState.revision + 1);
    expect(room.state.environmentalPrivate?.readings[0]).not.toBe(firstServerReportBeforeDrop);
    expect(room.state.environmentalPrivate?.toJSON()).toEqual(privateBeforeReconnect);
    const peerDropPatch = { offset: 0 };
    encoder.encode(peerDropPatch);
    encoder.encodeView(biologicalView, peerDropPatch.offset, peerDropPatch);
    encoder.discardChanges();

    const firstReplacement = transferredReconnectClient(environmentalClient);
    expect(firstReplacement).not.toBe(environmentalClient);
    expect(firstReplacement.sessionId).toBe(environmentalClient.sessionId);
    room.onReconnect(firstReplacement);
    const firstReplacementView = firstReplacement.view;
    if (firstReplacementView === undefined) throw new Error('Missing transferred StateView.');
    expect(firstReplacement.userData).toEqual({ seatId: 'SEAT_A', role: 'ENVIRONMENTAL' });
    expect(room.state.participants.get('SEAT_A')?.connection).toBe('CONNECTED');
    const reconnectShared = { offset: 0 };
    environmentalDecoder.decode(encoder.encode(reconnectShared));
    encoder.discardChanges();
    decodeViewPatch(encoder, firstReplacementView, environmentalDecoder);
    expect(environmentalState.environmentalPrivate?.toJSON()).toEqual(privateBeforeReconnect);
    expect(environmentalState.biologicalPrivate).toBeUndefined();
    expect(environmentalState.revision).toBe(room.state.revision);
    expect(firstReplacementView).toBe(retainedView);

    dispatchRoomCommand(room, firstReplacement, 'watch.complete', {
      playbackId: room.state.playback.playbackId,
    });
    dispatchRoomCommand(room, biologicalClient, 'watch.complete', {
      playbackId: room.state.playback.playbackId,
    });
    dispatchRoomCommand(room, firstReplacement, 'reflection.continue.setReady', { ready: true });
    dispatchRoomCommand(room, biologicalClient, 'reflection.continue.setReady', { ready: true });
    dispatchRoomCommand(room, firstReplacement, 'day.advance.setReady', { ready: true });
    dispatchRoomCommand(room, biologicalClient, 'day.advance.setReady', { ready: true });
    expect(room.state.phase).toBe('WATCHING');
    decodeViewPatch(encoder, firstReplacementView, environmentalDecoder);
    const privateAfterAuthorityChange = environmentalState.environmentalPrivate?.toJSON();
    expect(privateAfterAuthorityChange?.readings).toHaveLength(
      privateBeforeReconnect?.readings.length ?? 0,
    );
    expect(privateAfterAuthorityChange).not.toEqual(privateBeforeReconnect);
    expect(environmentalState.biologicalPrivate).toBeUndefined();

    room.onDrop(firstReplacement);
    const secondPeerDropPatch = { offset: 0 };
    encoder.encode(secondPeerDropPatch);
    encoder.encodeView(biologicalView, secondPeerDropPatch.offset, secondPeerDropPatch);
    encoder.discardChanges();
    const secondReplacement = transferredReconnectClient(firstReplacement);
    expect(secondReplacement).not.toBe(firstReplacement);
    expect(secondReplacement.sessionId).toBe(firstReplacement.sessionId);
    room.onReconnect(secondReplacement);
    const secondReplacementView = secondReplacement.view;
    if (secondReplacementView === undefined) throw new Error('Missing transferred StateView.');
    const secondReconnectShared = { offset: 0 };
    environmentalDecoder.decode(encoder.encode(secondReconnectShared));
    encoder.discardChanges();
    decodeViewPatch(encoder, secondReplacementView, environmentalDecoder);
    expect(environmentalState.environmentalPrivate?.toJSON()).toEqual(privateAfterAuthorityChange);
    expect(environmentalState.biologicalPrivate).toBeUndefined();
    expect(environmentalState.revision).toBe(room.state.revision);
    expect(secondReplacementView).toBe(retainedView);

    room.onDrop(secondReplacement);
    const mismatchedReplacement = transferredReconnectClient(secondReplacement);
    mismatchedReplacement.view = biologicalView;
    const revisionBeforeMismatch = room.state.revision;
    expect(() => room.onReconnect(mismatchedReplacement)).toThrow('StateView ownership mismatch');
    expect(room.state.revision).toBe(revisionBeforeMismatch);
    expect(room.state.participants.get('SEAT_A')?.connection).toBe('RECONNECTING');
  });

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
