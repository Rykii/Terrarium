import { describe, expect, it } from 'vitest';

import {
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  STUDY_ID,
  type ObserverRole,
  type PlayerSessionProjection,
  type TerrariumRoomStateProjection,
} from '@terrarium/game-protocol/client';

import { ClientProjectionCache } from './client-projection';

function player(
  role: ObserverRole | 'UNASSIGNED',
  seatId: PlayerSessionProjection['seatId'] = 'SEAT_A',
): PlayerSessionProjection {
  return {
    seatId,
    role,
    connection: 'CONNECTED',
    lobbyReady: false,
    advanceReady: false,
    watchComplete: false,
    continueReady: false,
    capacityRemaining: 2,
  };
}

function roomState(
  revision: number,
  role: ObserverRole | 'UNASSIGNED' = 'ENVIRONMENTAL',
  includeBiologicalPrivate = true,
): TerrariumRoomStateProjection {
  return {
    protocolVersion: PROTOCOL_VERSION,
    contentHash: 'content-hash',
    engineContractVersion: ENGINE_CONTRACT_VERSION,
    revision,
    phase: revision === 1 ? 'WAITING' : 'OBSERVING',
    peerPresence: 'ACTIVE',
    day: 1,
    study: {
      studyId: STUDY_ID,
      title: 'Living Paddy',
      researchQuestion: 'What changes?',
      observationPeriodDays: 4,
      entityCatalog: new Map([
        [
          'organism.species',
          {
            contentId: 'organism.species',
            entityKind: 'species',
            commonName: 'Rice Frog',
            scientificName: 'Fejervarya kawamurai',
            shortDescription: 'A public species.',
            sourceIds: ['source-a'],
          },
        ],
        [
          'organism.functional-group',
          {
            contentId: 'organism.functional-group',
            entityKind: 'functional_group',
            commonName: 'Paddy midges',
            shortDescription: 'A functional-group proxy.',
            sourceIds: ['source-b'],
          },
        ],
      ]),
      sources: new Map([
        [
          'source-a',
          {
            sourceId: 'source-a',
            title: 'Paddy field study',
            year: 2024,
            locatorUrl: 'https://example.test/source-a',
          },
        ],
      ]),
      interventionCatalog: new Map([
        [
          'intervention.environment.irrigate-patch',
          {
            typeId: 'intervention.environment.irrigate-patch',
            role: 'ENVIRONMENTAL',
            target: 'HEX',
            capacityCost: 1,
            playerText: 'Add water locally.',
            eligibleTargetIds: ['cell-a', 'cell-b'],
          },
        ],
      ]),
    },
    participants: new Map([
      ['SEAT_A', player(role)],
      ['SEAT_B', player('BIOLOGICAL', 'SEAT_B')],
    ]),
    publicWorld: {
      worldRevision: revision,
      cells: new Map([
        [
          'cell-a',
          {
            coordinate: { column: 2, row: 3 },
            terrain: 'MUD',
            wetnessBand: 'DAMP',
            lightBand: 'MIXED',
            visibleEntityGroups: [{ groupId: 'group-frog-a', contentId: 'organism.public' }],
            publicCues: ['still-water'],
          },
        ],
      ]),
      weather: 'CLEAR',
      timeBand: 'MORNING',
    },
    pendingInterventions: new Map([
      [
        'plan-a',
        {
          interventionId: 'plan-a',
          typeId: 'intervention.environment.irrigate-patch',
          targetId: 'cell-a',
          authorSeatId: 'SEAT_A',
          capacityCost: 1,
        },
      ],
    ]),
    notebook: {
      hypotheses: new Map(),
      sharedObservations: new Map(),
      discoveredRelationshipIds: [],
    },
    playback: {
      playbackId: '',
      day: 1,
      status: 'NONE',
      events: [
        {
          eventId: 'event-a',
          ordinal: 0,
          cue: 'ENTITY_MOVED',
          actorGroupId: 'group-frog-a',
          targetGroupId: 'group-midge-a',
          actorContentId: 'organism.species',
          targetContentId: 'organism.functional-group',
          fromCellId: 'cell-a',
          toCellId: 'cell-b',
        },
      ],
    },
    outcome: {
      status: 'FINAL',
      outcome: 'RECOVERING',
      summary: 'The modeled paddy is recovering.',
      reasonIds: ['reason-a'],
      abstractionIds: ['abstraction-a'],
      sourceIds: ['source-a'],
    },
    environmentalPrivate: {
      reportRevision: revision,
      readings: [
        {
          observationId: 'environment-secret',
          day: 1,
          kind: 'WATER',
          band: 'shallow',
          trend: 'STABLE',
          text: 'environment-only text',
        },
      ],
    },
    ...(includeBiologicalPrivate
      ? {
          biologicalPrivate: {
            reportRevision: revision,
            observations: [
              {
                observationId: 'biology-secret',
                day: 1,
                kind: 'FEEDING' as const,
                trend: 'RISING' as const,
                text: 'biology-only text',
              },
            ],
          },
        }
      : {}),
  };
}

describe('ClientProjectionCache', () => {
  it('keeps the same snapshot reference for the same revision', () => {
    const cache = new ClientProjectionCache();
    const first = cache.project(roomState(1), 'SEAT_A');
    const sameRevision = cache.project({ ...roomState(1), phase: 'COMPLETED' }, 'SEAT_A');

    expect(sameRevision).toBe(first);
  });

  it('creates a new immutable snapshot for a different revision', () => {
    const cache = new ClientProjectionCache();
    const first = cache.project(roomState(1), 'SEAT_A');
    const second = cache.project(roomState(2), 'SEAT_A');

    expect(second).not.toBe(first);
    expect(second.phase).toBe('OBSERVING');
    expect(Object.isFrozen(second)).toBe(true);
    expect(Object.isFrozen(second.study)).toBe(true);
    expect(Object.isFrozen(second.study.entityCatalog)).toBe(true);
    expect(Object.isFrozen(second.study.sources)).toBe(true);
    expect(Object.isFrozen(second.study.interventionCatalog)).toBe(true);
    expect(Object.isFrozen(second.participants)).toBe(true);
    expect(Object.isFrozen(second.publicWorld.cells.get('cell-a'))).toBe(true);
    expect(Object.isFrozen(second.publicWorld.cells.get('cell-a')?.coordinate)).toBe(true);
    expect(Object.isFrozen(second.pendingInterventions)).toBe(true);
    expect(Object.isFrozen(second.outcome)).toBe(true);
    expect(() => (second.publicWorld.cells as Map<string, unknown>).set('cell-b', {})).toThrow(
      TypeError,
    );
  });

  it('deep-copies every public render and planning field into immutable values', () => {
    const raw = roomState(2);
    const snapshot = new ClientProjectionCache().project(raw, 'SEAT_A');
    const species = snapshot.study.entityCatalog.get('organism.species');
    const functionalGroup = snapshot.study.entityCatalog.get('organism.functional-group');
    const source = snapshot.study.sources.get('source-a');
    const tool = snapshot.study.interventionCatalog.get('intervention.environment.irrigate-patch');
    const cell = snapshot.publicWorld.cells.get('cell-a');
    const plan = snapshot.pendingInterventions.get('plan-a');
    const playbackEvent = snapshot.playback.events[0];

    expect(snapshot.day).toBe(1);
    expect(snapshot.study).toMatchObject({
      title: 'Living Paddy',
      researchQuestion: 'What changes?',
      observationPeriodDays: 4,
    });
    expect(species).toMatchObject({ scientificName: 'Fejervarya kawamurai' });
    expect(functionalGroup).not.toHaveProperty('scientificName');
    expect(source).toMatchObject({ year: 2024 });
    expect(tool?.eligibleTargetIds).toEqual(['cell-a', 'cell-b']);
    expect(cell).toMatchObject({
      coordinate: { column: 2, row: 3 },
      visibleEntityGroups: [{ groupId: 'group-frog-a', contentId: 'organism.public' }],
    });
    expect(snapshot.participants.get('SEAT_B')).toMatchObject({
      seatId: 'SEAT_B',
      role: 'BIOLOGICAL',
    });
    expect(plan).toMatchObject({ interventionId: 'plan-a', targetId: 'cell-a' });
    expect(playbackEvent).toMatchObject({
      actorGroupId: 'group-frog-a',
      targetGroupId: 'group-midge-a',
    });
    expect(snapshot.outcome).toMatchObject({
      status: 'FINAL',
      outcome: 'RECOVERING',
    });

    expect(snapshot.study).not.toBe(raw.study);
    expect(species).not.toBe(raw.study.entityCatalog.get('organism.species'));
    expect(tool?.eligibleTargetIds).not.toBe(
      raw.study.interventionCatalog.get('intervention.environment.irrigate-patch')
        ?.eligibleTargetIds,
    );
    expect(cell).not.toBe(raw.publicWorld.cells.get('cell-a'));
    expect(plan).not.toBe(raw.pendingInterventions.get('plan-a'));
    expect(snapshot.outcome).not.toBe(raw.outcome);

    expect(Object.isFrozen(species?.sourceIds)).toBe(true);
    expect(Object.isFrozen(tool?.eligibleTargetIds)).toBe(true);
    expect(Object.isFrozen(cell?.visibleEntityGroups[0])).toBe(true);
    expect(Object.isFrozen(snapshot.participants.get('SEAT_B'))).toBe(true);
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(snapshot.playback.events)).toBe(true);
    expect(Object.isFrozen(snapshot.outcome.reasonIds)).toBe(true);
    expect(Object.isFrozen(snapshot.outcome.abstractionIds)).toBe(true);
    expect(Object.isFrozen(snapshot.outcome.sourceIds)).toBe(true);

    expect(() => (snapshot.study.entityCatalog as Map<string, unknown>).set('leak', {})).toThrow(
      TypeError,
    );
    expect(() => (snapshot.participants as Map<string, unknown>).set('SEAT_A', {})).toThrow(
      TypeError,
    );
    expect(() => (snapshot.pendingInterventions as Map<string, unknown>).clear()).toThrow(
      TypeError,
    );

    (raw.study.entityCatalog.get('organism.species')?.sourceIds as string[]).push('source-leak');
    (
      raw.study.interventionCatalog.get('intervention.environment.irrigate-patch')
        ?.eligibleTargetIds as string[]
    ).push('cell-leak');
    (raw.publicWorld.cells.get('cell-a')?.coordinate as { column: number }).column = 6;
    (raw.participants.get('SEAT_B') as { role: ObserverRole | 'UNASSIGNED' }).role =
      'ENVIRONMENTAL';
    (raw.pendingInterventions.get('plan-a') as { targetId: string }).targetId = 'cell-leak';
    (raw.playback.events[0] as { actorGroupId?: string }).actorGroupId = 'group-leak';
    (raw.outcome.reasonIds as string[]).push('reason-leak');

    expect(species?.sourceIds).toEqual(['source-a']);
    expect(tool?.eligibleTargetIds).toEqual(['cell-a', 'cell-b']);
    expect(cell?.coordinate.column).toBe(2);
    expect(snapshot.participants.get('SEAT_B')?.role).toBe('BIOLOGICAL');
    expect(plan?.targetId).toBe('cell-a');
    expect(playbackEvent?.actorGroupId).toBe('group-frog-a');
    expect(snapshot.outcome.reasonIds).toEqual(['reason-a']);
  });

  it('projects only the private field visible to the current role', () => {
    const cache = new ClientProjectionCache();
    const environmental = cache.project(roomState(1, 'ENVIRONMENTAL'), 'SEAT_A');

    expect(environmental.myPrivateReport).toHaveProperty('readings');
    expect(JSON.stringify(environmental)).not.toContain('biology-only text');

    const biologicalState = roomState(2, 'BIOLOGICAL');
    const biological = cache.project(biologicalState, 'SEAT_A');
    expect(biological.myPrivateReport).toHaveProperty('observations');
    expect(JSON.stringify(biological)).not.toContain('environment-only text');

    const disappearedState = roomState(3, 'BIOLOGICAL', false);
    const disappeared = cache.project(disappearedState, 'SEAT_A');
    expect(disappeared.myPrivateReport).toBeUndefined();
    expect(JSON.stringify(disappeared)).not.toContain('biology-only text');
  });

  it('selects mySession only from the server-issued seat identity', () => {
    const cache = new ClientProjectionCache();
    const state = roomState(1);
    const seatB: PlayerSessionProjection = {
      ...player('BIOLOGICAL', 'SEAT_B'),
      capacityRemaining: 1,
    };
    const withBothSeats: TerrariumRoomStateProjection = {
      ...state,
      participants: new Map([
        ['SEAT_A', state.participants.get('SEAT_A') as PlayerSessionProjection],
        ['SEAT_B', seatB],
      ]),
    };

    const snapshot = cache.project(withBothSeats, 'SEAT_B');

    expect(snapshot.mySession).toEqual(seatB);
    expect(snapshot.myPrivateReport).toHaveProperty('observations');
  });
});
