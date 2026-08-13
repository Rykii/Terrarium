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

function player(role: ObserverRole | 'UNASSIGNED'): PlayerSessionProjection {
  return {
    seatId: 'SEAT_A',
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
      entityCatalog: new Map(),
      sources: new Map(),
    },
    participants: new Map([['SEAT_A', player(role)]]),
    publicWorld: {
      worldRevision: revision,
      cells: new Map([
        [
          'cell-a',
          {
            terrain: 'MUD',
            wetnessBand: 'DAMP',
            lightBand: 'MIXED',
            visibleEntityGroups: [{ contentId: 'organism.public' }],
            publicCues: ['still-water'],
          },
        ],
      ]),
      weather: 'CLEAR',
      timeBand: 'MORNING',
    },
    pendingInterventions: new Map(),
    notebook: {
      hypotheses: new Map(),
      sharedObservations: new Map(),
      discoveredRelationshipIds: [],
    },
    playback: {
      playbackId: '',
      day: 1,
      status: 'NONE',
      events: [],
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
    expect(Object.isFrozen(second.publicWorld.cells.get('cell-a'))).toBe(true);
    expect(() => (second.publicWorld.cells as Map<string, unknown>).set('cell-b', {})).toThrow(
      TypeError,
    );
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
      ...player('BIOLOGICAL'),
      seatId: 'SEAT_B',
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
