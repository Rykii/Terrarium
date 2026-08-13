import {
  STUDY_ID,
  type ClientProjection,
  type InterventionToolProjection,
  type ObserverRole,
  type PlayerSessionProjection,
  type RoomPhase,
} from '@terrarium/game-protocol/client';

function session(
  seatId: PlayerSessionProjection['seatId'],
  role: PlayerSessionProjection['role'],
  overrides: Partial<PlayerSessionProjection> = {},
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
    ...overrides,
  };
}

export const environmentalTool: InterventionToolProjection = {
  typeId: 'intervention.environment.irrigate-patch',
  role: 'ENVIRONMENTAL',
  target: 'HEX',
  capacityCost: 1,
  playerText: '局部补水',
  eligibleTargetIds: ['cell-0-0', 'cell-1-0'],
};

export const environmentalNoIntervention: InterventionToolProjection = {
  typeId: 'intervention.environment.no-intervention',
  role: 'ENVIRONMENTAL',
  target: 'WORLD',
  capacityCost: 0,
  playerText: '本日不干预',
  eligibleTargetIds: [],
};

export const biologicalTool: InterventionToolProjection = {
  typeId: 'intervention.biological.place-refuge',
  role: 'BIOLOGICAL',
  target: 'HEX',
  capacityCost: 1,
  playerText: '放置临时庇护',
  eligibleTargetIds: ['cell-2-2'],
};

export interface ProjectionFixtureOptions {
  readonly phase?: RoomPhase;
  readonly role?: ObserverRole | 'UNASSIGNED';
  readonly peerPresence?: ClientProjection['peerPresence'];
  readonly capacityRemaining?: number;
  readonly hasPlan?: boolean;
}

export function projectionFixture({
  capacityRemaining = 2,
  hasPlan = false,
  peerPresence = 'ACTIVE',
  phase = 'OBSERVING',
  role = 'ENVIRONMENTAL',
}: ProjectionFixtureOptions = {}): ClientProjection {
  const me = session('SEAT_A', role, { capacityRemaining });
  const peer = session('SEAT_B', role === 'ENVIRONMENTAL' ? 'BIOLOGICAL' : 'ENVIRONMENTAL');
  const cells = new Map<
    string,
    ClientProjection['publicWorld']['cells'] extends ReadonlyMap<string, infer TCell>
      ? TCell
      : never
  >();
  for (let row = 0; row < 7; row += 1) {
    for (let column = 0; column < 7; column += 1) {
      const cellId = `cell-${column}-${row}`;
      cells.set(cellId, {
        coordinate: { column, row },
        terrain: column % 3 === 0 ? 'SHALLOW_WATER' : row % 2 === 0 ? 'RICE' : 'MUD',
        wetnessBand: column % 2 === 0 ? 'WET' : 'DAMP',
        lightBand: row % 2 === 0 ? 'BRIGHT' : 'MIXED',
        visibleEntityGroups:
          cellId === 'cell-0-0'
            ? [
                {
                  groupId: 'group-chironomid-public',
                  contentId: 'organism.jp-paddy.chironomid-proxy',
                },
              ]
            : [],
        publicCues: cellId === 'cell-0-0' ? ['水面有细小活动'] : [],
      });
    }
  }

  return {
    revision: 4,
    phase,
    peerPresence,
    day: 2,
    study: {
      studyId: STUDY_ID,
      title: '活着的水田',
      researchQuestion: '在有限人工干预下，这个微型水田生态系统能否维持稳定？',
      observationPeriodDays: 4,
      entityCatalog: new Map([
        [
          'organism.jp-paddy.chironomid-proxy',
          {
            contentId: 'organism.jp-paddy.chironomid-proxy',
            entityKind: 'functional_group',
            commonName: '水田摇蚊功能群',
            scientificName: 'FORBIDDEN SCIENTIFIC NAME',
            shortDescription: '作为功能群粒度呈现的微小水生昆虫活动。',
            sourceIds: ['source.functional-group'],
          },
        ],
        [
          'organism.jp-paddy.rice',
          {
            contentId: 'organism.jp-paddy.rice',
            entityKind: 'species',
            commonName: '水稻',
            scientificName: 'Oryza sativa',
            shortDescription: '水田中的生产者与微生境结构。',
            sourceIds: ['source.rice'],
          },
        ],
      ]),
      sources: new Map([
        ['source.rice', { sourceId: 'source.rice', title: 'Rice habitat reference', year: 2024 }],
      ]),
      interventionCatalog: new Map([
        [environmentalTool.typeId, environmentalTool],
        [environmentalNoIntervention.typeId, environmentalNoIntervention],
        [biologicalTool.typeId, biologicalTool],
      ]),
    },
    participants: new Map([
      [me.seatId, me],
      [peer.seatId, peer],
    ]),
    publicWorld: {
      worldRevision: 2,
      cells,
      weather: 'CLOUDY',
      timeBand: 'DAY',
    },
    pendingInterventions: hasPlan
      ? new Map([
          [
            'intervention-self',
            {
              interventionId: 'intervention-self',
              typeId: 'intervention.environment.irrigate-patch',
              targetId: 'cell-0-0',
              authorSeatId: 'SEAT_A',
              capacityCost: 1,
            },
          ],
        ])
      : new Map(),
    mySession: me,
    ...(role === 'BIOLOGICAL'
      ? {
          myPrivateReport: {
            reportRevision: 3,
            observations: [
              {
                observationId: 'observation-bio',
                day: 2,
                cellId: 'cell-0-0',
                contentId: 'organism.jp-paddy.chironomid-proxy',
                kind: 'MOVEMENT' as const,
                trend: 'RISING' as const,
                text: '仅你可见的活动热点正在扩大。',
              },
            ],
          },
        }
      : role === 'ENVIRONMENTAL'
        ? {
            myPrivateReport: {
              reportRevision: 3,
              readings: [
                {
                  observationId: 'observation-env',
                  day: 2,
                  cellId: 'cell-0-0',
                  kind: 'WATER' as const,
                  band: '浅',
                  trend: 'FALLING' as const,
                  text: '仅你可见的水面范围正在收窄。',
                },
              ],
            },
          }
        : {}),
    notebook: {
      hypotheses: new Map([
        [
          'hypothesis-1',
          {
            hypothesisId: 'hypothesis-1',
            authorSeatId: 'SEAT_A',
            text: '水面收窄可能与活动区域变化有关。',
            tags: ['观察假设'],
            createdDay: 1,
            status: 'WEAKLY_SUPPORTED',
          },
        ],
      ]),
      sharedObservations: new Map([
        [
          'shared-1',
          {
            observationId: 'shared-1',
            sharedBySeatId: 'SEAT_A',
            day: 1,
            kind: 'WATER',
            trend: 'FALLING',
            text: '东侧水面比昨日更窄。',
          },
        ],
      ]),
      discoveredRelationshipIds: ['relationship-water-activity'],
    },
    playback: {
      playbackId: 'playback-day-2',
      day: 2,
      status: phase === 'WATCHING' ? 'PLAYING' : 'COMPLETE',
      events: [
        {
          eventId: 'event-water',
          ordinal: 0,
          cue: 'WATER_CHANGED',
          toCellId: 'cell-0-0',
          magnitudeBand: 'VISIBLE',
        },
      ],
    },
    outcome: {
      status: phase === 'COMPLETED' ? 'FINAL' : 'NONE',
      outcome: phase === 'COMPLETED' ? 'INCONCLUSIVE' : 'INCONCLUSIVE',
      summary: phase === 'COMPLETED' ? '本局信号仍有多种解释。' : '',
      reasonIds: phase === 'COMPLETED' ? ['reason-water'] : [],
      abstractionIds: phase === 'COMPLETED' ? ['abstraction-time'] : [],
      sourceIds: phase === 'COMPLETED' ? ['source.rice'] : [],
    },
  };
}
