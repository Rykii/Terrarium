import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CLIENT_MESSAGE_TYPES,
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  SERVER_MESSAGE_TYPES,
  STUDY_ID,
  clientCommandSchema,
  type ClientCommandFor,
  type ClientMessageType,
  type ClientProjection,
  type CommandEnvelope,
  type CommandResult,
  type SeatId,
} from '@terrarium/game-protocol';
import {
  study01ContentBundle,
  study01ContentHash,
  study01RuntimeStudy,
} from '@terrarium/game-content';

import {
  createTerrariumServer,
  InterventionMappingError,
  mapStudy01AcceptedInterventions,
  readTerrariumServerEnvironment,
  type TerrariumServerApplication,
  type TerrariumServerEndpoints,
} from '../../apps/server/src/app.config.js';
import { RoomApplicationService } from '../../apps/server/src/application/index.js';
import { GameSessionClient } from '../../apps/web/src/session/game-session-client.js';
import { ReservationHttpClient } from '../../apps/web/src/session/reservation-http-client.js';
import { InspectableRoomConnector, MemorySessionStorage } from './live-test-client.js';

const FIXED_SEED = '0123456789abcdef0123456789abcdef';
const FINAL_AUTHORITATIVE_STATE_HASH =
  '363e2161b6268aec82368903b97c7f80ab87e80671e51e784efe9fba8ceeb77c';
const EVIDENCE_HYPOTHESIS_TAG = 'retained-water-supports-frog-habitat';
const DISCOVERED_ABSTRACTION_ID = 'abstraction.study01.frog-water';
const HELD_SCIENTIFIC_NAME = 'Chironomus kiiensis';
const HELD_TAXON_ID = 'taxon.jp.chironomus-kiiensis';
const FUNCTIONAL_GROUP_INTERNAL_ID = 'taxon.jp-paddy.chironomid-guild';
const RESEARCHER_ONLY_CLAIM_ID = 'claim.science.midge-kanto-historical-record';

interface LivePair {
  readonly api: ReservationHttpClient;
  readonly experimentId: string;
  readonly inviteCode: string;
  readonly a: GameSessionClient;
  readonly b: GameSessionClient;
  readonly connectorA: InspectableRoomConnector;
  readonly connectorB: InspectableRoomConnector;
  readonly storageA: MemorySessionStorage;
  readonly storageB: MemorySessionStorage;
}

class DeterministicCommandIds {
  #next = 1;

  next(): string {
    const suffix = this.#next.toString(16).padStart(12, '0');
    this.#next += 1;
    return `00000000-0000-4000-8000-${suffix}`;
  }
}

const ids = new DeterministicCommandIds();
const resolvedStateHashes: string[] = [];
let application: TerrariumServerApplication;
let endpoints: TerrariumServerEndpoints;

function command<TPayload>(
  expectedRevision: number,
  payload: TPayload,
  commandId = ids.next(),
): CommandEnvelope<TPayload> {
  return {
    protocolVersion: PROTOCOL_VERSION,
    commandId,
    expectedRevision,
    payload,
  };
}

function currentRevision(client: GameSessionClient): number {
  return client.getSnapshot().revision;
}

function executeApplicationCommand(
  service: RoomApplicationService,
  seatId: SeatId,
  type: ClientMessageType,
  payload: unknown,
) {
  return service.execute(
    seatId,
    clientCommandSchema.parse({
      type,
      command: command(service.projection.revision, payload),
    }),
  );
}

function waitForProjection(
  client: GameSessionClient,
  predicate: (projection: ClientProjection) => boolean,
  timeoutMs = 3_000,
): Promise<ClientProjection> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let unsubscribe = (): void => undefined;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      unsubscribe();
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for ClientProjection.`));
    }, timeoutMs);
    const check = (): void => {
      if (settled) return;
      let projection: ClientProjection;
      try {
        projection = client.getSnapshot();
      } catch {
        return;
      }
      if (!predicate(projection)) return;
      settled = true;
      clearTimeout(timeout);
      unsubscribe();
      resolve(projection);
    };
    unsubscribe = client.subscribe(check);
    check();
    if (settled) {
      unsubscribe();
    }
  });
}

async function syncRevision(
  clients: readonly GameSessionClient[],
  revision: number,
): Promise<void> {
  await Promise.all(
    clients.map((client) => waitForProjection(client, (state) => state.revision === revision)),
  );
}

async function accepted<TType extends ClientMessageType>(
  actor: GameSessionClient,
  observers: readonly GameSessionClient[],
  type: TType,
  input: ClientCommandFor<TType>,
): Promise<Extract<CommandResult, { revision: number }>> {
  const result = await actor.send(type, input);
  expect(result).not.toHaveProperty('error');
  try {
    await syncRevision(observers, result.revision);
  } catch (error) {
    const visibleRevisions = observers.map((client) => {
      try {
        const snapshot = client.getSnapshot();
        return `${snapshot.revision}:${snapshot.phase}:${snapshot.peerPresence}`;
      } catch {
        return 'unavailable';
      }
    });
    throw new Error(
      `Command ${type} was acknowledged at revision ${result.revision}, but projections remained ${visibleRevisions.join(', ')}.`,
      { cause: error },
    );
  }
  return result;
}

async function createPair(): Promise<LivePair> {
  const api = new ReservationHttpClient({
    apiBaseUrl: endpoints.apiBaseUrl,
    contentHash: study01ContentHash,
  });
  const created = await api.createExperiment();
  const joined = await api.joinExperiment(created.inviteCode);

  expect(created.seatId).toBe('SEAT_A');
  expect(joined.seatId).toBe('SEAT_B');
  expect(joined.experimentId).toBe(created.experimentId);
  expect(created.seatReservation.roomId).toBe(joined.seatReservation.roomId);

  const connectorA = new InspectableRoomConnector(endpoints.endpoint);
  const connectorB = new InspectableRoomConnector(endpoints.endpoint);
  const storageA = new MemorySessionStorage();
  const storageB = new MemorySessionStorage();
  const a = new GameSessionClient({
    contentHash: study01ContentHash,
    endpoint: endpoints.endpoint,
    roomConnector: connectorA,
    sessionStorage: storageA,
  });
  const b = new GameSessionClient({
    contentHash: study01ContentHash,
    endpoint: endpoints.endpoint,
    roomConnector: connectorB,
    sessionStorage: storageB,
  });
  await a.connect(created);
  await b.connect(joined);
  const pair: LivePair = {
    api,
    experimentId: created.experimentId,
    inviteCode: created.inviteCode,
    a,
    b,
    connectorA,
    connectorB,
    storageA,
    storageB,
  };
  try {
    const joinedProjections = await Promise.all([
      waitForProjection(a, (state) => state.participants.size === 2),
      waitForProjection(b, (state) => state.participants.size === 2),
    ]);
    expect(joinedProjections.map(({ revision }) => revision)).toEqual([2, 2]);

    for (const state of [connectorA.connection.state, connectorB.connection.state]) {
      expect(state.protocolVersion).toBe(PROTOCOL_VERSION);
      expect(state.engineContractVersion).toBe(ENGINE_CONTRACT_VERSION);
      expect(state.contentHash).toBe(study01ContentHash);
      expect(state.study.studyId).toBe(STUDY_ID);
    }
    return pair;
  } catch (error) {
    await closePair(pair);
    throw error;
  }
}

async function closePair(pair: LivePair): Promise<void> {
  await Promise.allSettled([pair.a.disconnect(), pair.b.disconnect()]);
}

async function selectRolesAndReady(pair: LivePair): Promise<void> {
  const clients = [pair.a, pair.b] as const;
  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.SELECT_ROLE,
    command(currentRevision(pair.a), { role: 'ENVIRONMENTAL' as const }),
  );
  await accepted(
    pair.b,
    clients,
    CLIENT_MESSAGE_TYPES.SELECT_ROLE,
    command(currentRevision(pair.b), { role: 'BIOLOGICAL' as const }),
  );
  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.SET_LOBBY_READY,
    command(currentRevision(pair.a), { ready: true }),
  );
  await accepted(
    pair.b,
    clients,
    CLIENT_MESSAGE_TYPES.SET_LOBBY_READY,
    command(currentRevision(pair.b), { ready: true }),
  );
  expect(pair.a.getSnapshot().phase).toBe('OBSERVING');
  expect(pair.b.getSnapshot().phase).toBe('OBSERVING');
}

function interventionTargets(pair: LivePair): {
  readonly cellId: string;
  readonly destinationCellId: string;
  readonly groupId: string;
} {
  const cells = [...pair.a.getSnapshot().publicWorld.cells];
  for (const [sourceCellId, cell] of cells) {
    const group = cell.visibleEntityGroups[0];
    const destination = cells.find(([candidate]) => candidate !== sourceCellId);
    if (group !== undefined && destination !== undefined) {
      return {
        cellId: sourceCellId,
        destinationCellId: destination[0],
        groupId: group.groupId,
      };
    }
  }
  throw new Error('The public world has no relocatable visible group.');
}

async function proposeDay(pair: LivePair, observationDay: number): Promise<void> {
  const clients = [pair.a, pair.b] as const;
  const targets = interventionTargets(pair);
  if (observationDay === 1) {
    await accepted(
      pair.a,
      clients,
      CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION,
      command(currentRevision(pair.a), {
        interventionId: 'intervention.test.environment-day-1',
        typeId: 'intervention.environment.irrigate-patch' as const,
        targetId: targets.cellId,
        parameters: {},
      }),
    );
    await accepted(
      pair.b,
      clients,
      CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION,
      command(currentRevision(pair.b), {
        interventionId: 'intervention.test.biological-day-1',
        typeId: 'intervention.biological.relocate-cluster' as const,
        targetId: targets.groupId,
        parameters: { destinationCellId: targets.destinationCellId },
      }),
    );
    return;
  }

  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION,
    command(currentRevision(pair.a), {
      interventionId: `intervention.test.environment-day-${observationDay}`,
      typeId: 'intervention.environment.no-intervention' as const,
      targetId: 'world',
      parameters: {},
    }),
  );
  await accepted(
    pair.b,
    clients,
    CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION,
    command(currentRevision(pair.b), {
      interventionId: `intervention.test.biological-day-${observationDay}`,
      typeId: 'intervention.biological.no-intervention' as const,
      targetId: 'world',
      parameters: {},
    }),
  );
}

async function advanceAndReflect(pair: LivePair, expectedDay: number): Promise<void> {
  const clients = [pair.a, pair.b] as const;
  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY,
    command(currentRevision(pair.a), { ready: true }),
  );
  await accepted(
    pair.b,
    clients,
    CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY,
    command(currentRevision(pair.b), { ready: true }),
  );
  expect(pair.a.getSnapshot().phase).toBe('WATCHING');
  expect(pair.a.getSnapshot().day).toBe(expectedDay);
  const playbackId = pair.a.getSnapshot().playback.playbackId;
  expect(playbackId.length).toBeGreaterThan(0);

  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.COMPLETE_WATCH,
    command(currentRevision(pair.a), { playbackId }),
  );
  await accepted(
    pair.b,
    clients,
    CLIENT_MESSAGE_TYPES.COMPLETE_WATCH,
    command(currentRevision(pair.b), { playbackId }),
  );
  expect(pair.a.getSnapshot().phase).toBe('REFLECTING');
}

async function continueStudy(pair: LivePair): Promise<void> {
  const clients = [pair.a, pair.b] as const;
  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.SET_CONTINUE_READY,
    command(currentRevision(pair.a), { ready: true }),
  );
  await accepted(
    pair.b,
    clients,
    CLIENT_MESSAGE_TYPES.SET_CONTINUE_READY,
    command(currentRevision(pair.b), { ready: true }),
  );
}

function assertPrivateProjectionBoundary(pair: LivePair): void {
  const environmentalState = pair.connectorA.connection.room.state;
  const biologicalState = pair.connectorB.connection.room.state;
  expect(environmentalState.environmentalPrivate).toBeDefined();
  expect(environmentalState.biologicalPrivate).toBeUndefined();
  expect(biologicalState.biologicalPrivate).toBeDefined();
  expect(biologicalState.environmentalPrivate).toBeUndefined();

  const environmentalReport = pair.a.getSnapshot().myPrivateReport;
  const biologicalReport = pair.b.getSnapshot().myPrivateReport;
  expect(environmentalReport).toBeDefined();
  expect(biologicalReport).toBeDefined();
  expect(environmentalReport).toHaveProperty('readings');
  expect(environmentalReport).not.toHaveProperty('observations');
  expect(biologicalReport).toHaveProperty('observations');
  expect(biologicalReport).not.toHaveProperty('readings');

  const environmentalJson = JSON.stringify(environmentalState.toJSON());
  const biologicalJson = JSON.stringify(biologicalState.toJSON());
  for (const encodedView of [environmentalJson, biologicalJson]) {
    expect(encodedView).not.toContain(HELD_SCIENTIFIC_NAME);
    expect(encodedView).not.toContain(HELD_TAXON_ID);
    expect(encodedView).not.toContain(FUNCTIONAL_GROUP_INTERNAL_ID);
    expect(encodedView).not.toContain(RESEARCHER_ONLY_CLAIM_ID);
  }

  const environmentalText = JSON.stringify(environmentalState.environmentalPrivate?.toJSON());
  const biologicalText = JSON.stringify(biologicalState.biologicalPrivate?.toJSON());
  expect(environmentalText).not.toBe('{}');
  expect(biologicalText).not.toBe('{}');
  expect(environmentalJson).not.toContain(biologicalText);
  expect(biologicalJson).not.toContain(environmentalText);
}

async function shareAndHypothesize(pair: LivePair): Promise<void> {
  const clients = [pair.a, pair.b] as const;
  const environmental = pair.a.getSnapshot().myPrivateReport;
  const biological = pair.b.getSnapshot().myPrivateReport;
  if (environmental === undefined || !('readings' in environmental)) {
    throw new Error('Environmental private readings are unavailable.');
  }
  if (biological === undefined || !('observations' in biological)) {
    throw new Error('Biological private observations are unavailable.');
  }
  if (environmental.readings.length === 0 || biological.observations.length === 0) {
    throw new Error(
      `Study 01 report counts were environmental=${environmental.readings.length}, biological=${biological.observations.length}.`,
    );
  }
  const environmentalObservationId = environmental.readings[0]?.observationId;
  if (environmentalObservationId === undefined) {
    throw new Error('The environmental report has no shareable observation ID.');
  }

  const privateBeforeCrossRoleAttempt = pair.b.getSnapshot().revision;
  const crossRole = await pair.b.send(
    CLIENT_MESSAGE_TYPES.SHARE_OBSERVATION,
    command(privateBeforeCrossRoleAttempt, {
      observationId: environmentalObservationId,
    }),
  );
  expect(crossRole).toMatchObject({
    revision: privateBeforeCrossRoleAttempt,
    error: { code: 'CONTENT_NOT_VISIBLE' },
  });

  for (const reading of environmental.readings) {
    await accepted(
      pair.a,
      clients,
      CLIENT_MESSAGE_TYPES.SHARE_OBSERVATION,
      command(currentRevision(pair.a), { observationId: reading.observationId }),
    );
  }
  for (const observation of biological.observations) {
    await accepted(
      pair.b,
      clients,
      CLIENT_MESSAGE_TYPES.SHARE_OBSERVATION,
      command(currentRevision(pair.b), { observationId: observation.observationId }),
    );
  }
  await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS,
    command(currentRevision(pair.a), {
      text: '保水变化可能与树蛙栖息活动的变化同时出现。',
      tags: [EVIDENCE_HYPOTHESIS_TAG],
    }),
  );
  const notebook = pair.a.getSnapshot().notebook;
  expect(notebook.sharedObservations.size).toBe(
    environmental.readings.length + biological.observations.length,
  );
  const hypotheses = [...notebook.hypotheses.values()];
  expect(hypotheses).toHaveLength(1);
  expect(hypotheses[0]).toMatchObject({
    authorSeatId: 'SEAT_A',
    tags: [EVIDENCE_HYPOTHESIS_TAG],
  });
  expect(hypotheses[0]?.status).toBe('WEAKLY_SUPPORTED');
  expect(notebook.discoveredRelationshipIds).toEqual([DISCOVERED_ABSTRACTION_ID]);
}

async function exerciseRetryAndReconnect(pair: LivePair): Promise<void> {
  const clients = [pair.a, pair.b] as const;
  const duplicateId = ids.next();
  const duplicateCommand = command(
    currentRevision(pair.a),
    { text: '重复传输只能建立一次的协作假设。', tags: ['retry'] },
    duplicateId,
  );
  const first = await accepted(
    pair.a,
    clients,
    CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS,
    duplicateCommand,
  );
  const hypothesesAfterFirst = pair.a.getSnapshot().notebook.hypotheses.size;
  const duplicate = await pair.a.send(CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS, duplicateCommand);
  expect(duplicate).toEqual(first);
  expect(pair.a.getSnapshot().notebook.hypotheses.size).toBe(hypothesesAfterFirst);

  const revisionBeforeStale = currentRevision(pair.b);
  const stale = await pair.b.send(
    CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS,
    command(revisionBeforeStale - 1, { text: '过期版本不得写入。', tags: ['stale'] }),
  );
  expect(stale).toMatchObject({
    revision: revisionBeforeStale,
    error: { code: 'STALE_REVISION' },
  });
  expect(currentRevision(pair.b)).toBe(revisionBeforeStale);

  const sdkRoomA = pair.connectorA.connection.room;
  const sessionIdBefore = sdkRoomA.sessionId;
  const privateBefore = JSON.stringify(pair.a.getSnapshot().myPrivateReport);
  sdkRoomA.reconnection.minUptime = 0;
  sdkRoomA.reconnection.delay = 250;
  sdkRoomA.reconnection.minDelay = 500;
  sdkRoomA.reconnection.maxDelay = 500;

  for (let reconnectAttempt = 1; reconnectAttempt <= 2; reconnectAttempt += 1) {
    const credentialBefore = pair.storageA.reconnectionToken(pair.experimentId);
    const revisionBeforeDrop = pair.b.getSnapshot().revision;
    const reconnected = new Promise<void>((resolve) => sdkRoomA.onReconnect.once(resolve));
    sdkRoomA.connection.close();

    const paused = await waitForProjection(
      pair.b,
      (state) => state.peerPresence === 'PAUSED_PEER_ABSENT',
    );
    expect(paused.revision).toBe(revisionBeforeDrop + 1);
    const peerAbsent = await pair.b.send(
      CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY,
      command(paused.revision, { ready: true }),
    );
    expect(peerAbsent).toMatchObject({ error: { code: 'PEER_ABSENT' } });
    expect(pair.b.getSnapshot().phase).toBe('OBSERVING');

    await reconnected;
    const reconnectedRevision = paused.revision + 1;
    const active = await Promise.all([
      waitForProjection(
        pair.a,
        (state) => state.peerPresence === 'ACTIVE' && state.revision === reconnectedRevision,
      ),
      waitForProjection(
        pair.b,
        (state) => state.peerPresence === 'ACTIVE' && state.revision === reconnectedRevision,
      ),
    ]);
    expect(active.map(({ revision }) => revision)).toEqual([
      reconnectedRevision,
      reconnectedRevision,
    ]);
    await Promise.resolve();
    const credentialAfter = pair.storageA.reconnectionToken(pair.experimentId);
    expect(sdkRoomA.sessionId).toBe(sessionIdBefore);
    expect(credentialAfter).not.toBe(credentialBefore);
    expect(pair.a.getSnapshot().mySession).toMatchObject({
      seatId: 'SEAT_A',
      role: 'ENVIRONMENTAL',
    });
    expect(JSON.stringify(pair.a.getSnapshot().myPrivateReport)).toBe(privateBefore);
    expect(sdkRoomA.state.environmentalPrivate).toBeDefined();
    expect(sdkRoomA.state.biologicalPrivate).toBeUndefined();
  }
}

async function completeStudy(pair: LivePair): Promise<void> {
  await selectRolesAndReady(pair);
  for (let observationDay = 1; observationDay <= 3; observationDay += 1) {
    await proposeDay(pair, observationDay);
    await advanceAndReflect(pair, observationDay + 1);
    if (observationDay === 1) {
      assertPrivateProjectionBoundary(pair);
      await shareAndHypothesize(pair);
    }
    await continueStudy(pair);
  }

  const final = pair.a.getSnapshot();
  expect(final.day).toBe(4);
  expect(final.phase).toBe('COMPLETED');
  expect(final.outcome.status).toBe('FINAL');
  expect(final.outcome.reasonIds.length).toBeGreaterThan(0);
  expect(final.outcome.sourceIds.length).toBeGreaterThan(0);
  expect(final.outcome.abstractionIds).toEqual([DISCOVERED_ABSTRACTION_ID]);
}

async function completeStudyAndCollectHashes(): Promise<readonly string[]> {
  const hashStart = resolvedStateHashes.length;
  const pair = await createPair();
  try {
    await completeStudy(pair);
  } finally {
    await closePair(pair);
  }
  const hashes = resolvedStateHashes.slice(hashStart);
  expect(hashes).toHaveLength(3);
  return hashes;
}

beforeAll(async () => {
  application = createTerrariumServer({
    host: '127.0.0.1',
    inviteWebOrigin: 'http://web.test',
    port: 0,
    testing: {
      fixedSeed: FIXED_SEED,
      onResolvedStateHash: (stateHash) => resolvedStateHashes.push(stateHash),
    },
  });
  expect(application.isReady()).toBe(false);
  endpoints = await application.start();
});

afterAll(async () => {
  vi.useRealTimers();
  await application.stop();
});

describe.sequential('WP-15 real vertical-slice integration', () => {
  it('reads only strict, secret-safe environment configuration', () => {
    const parsed = readTerrariumServerEnvironment({
      HOST: '::1',
      INVITE_WEB_ORIGIN: 'https://terrarium.example',
      PORT: '443',
    });
    expect(parsed).toMatchObject({ host: '::1', port: 443 });
    expect(parsed.inviteWebOrigin.href).toBe('https://terrarium.example/');

    for (const environment of [
      { HOST: 'http://127.0.0.1' },
      { HOST: '999.999.999.999' },
      { PORT: '0' },
      { PORT: '65536' },
      { INVITE_WEB_ORIGIN: 'https://user:private@example.test' },
      { INVITE_WEB_ORIGIN: 'https://example.test/invite/private' },
    ]) {
      expect(() => readTerrariumServerEnvironment(environment)).toThrow();
    }
    try {
      readTerrariumServerEnvironment({
        INVITE_WEB_ORIGIN: 'https://user:private@example.test',
      });
    } catch (error) {
      expect(error).toBeInstanceOf(TypeError);
      expect((error as Error).message).not.toContain('private');
    }
  });

  it('mounts health, readiness, HTTP reservations and the locked deployment contract', async () => {
    expect(application.isReady()).toBe(true);
    expect(application.contentHash).toBe(
      'd552b7047735d6f1b63a373918fc278a0a42bf140f61d433d0ac66c2ca486365',
    );
    expect(endpoints.contentHash).toBe(study01ContentHash);
    const [health, readiness] = await Promise.all([
      fetch(`${endpoints.apiBaseUrl}/healthz`),
      fetch(`${endpoints.apiBaseUrl}/readyz`),
    ]);
    expect(health.status).toBe(204);
    expect(readiness.status).toBe(204);
  });

  it('rejects any internal definition/effect drift with one safe deterministic error', () => {
    const definition = study01RuntimeStudy.interventions.find(
      (candidate) => candidate.id === 'intervention.biological.place-refuge',
    );
    if (definition === undefined) throw new Error('Missing Study 01 refuge definition.');
    expect(() =>
      mapStudy01AcceptedInterventions([
        {
          seatId: 'SEAT_B',
          proposal: {
            interventionId: 'intervention.test.invalid-refuge',
            typeId: 'intervention.biological.place-refuge',
            targetId: 'cell.study01.c0-r0',
            parameters: {},
          },
          definition: { ...definition, modelEffects: [] },
        },
      ]),
    ).toThrow(InterventionMappingError);
  });

  it('rolls back the room atomically when trusted intervention mapping drifts', () => {
    const service = new RoomApplicationService({
      bundle: study01ContentBundle,
      seed: FIXED_SEED,
      mapAcceptedInterventions: (inputs) =>
        mapStudy01AcceptedInterventions(
          inputs.map((input) =>
            input.proposal.typeId === 'intervention.biological.place-refuge'
              ? { ...input, definition: { ...input.definition, modelEffects: [] } }
              : input,
          ),
        ),
    });
    service.joinSeat('SEAT_A', 'mapping-session-a');
    service.joinSeat('SEAT_B', 'mapping-session-b');
    for (const [seatId, type, payload] of [
      ['SEAT_A', CLIENT_MESSAGE_TYPES.SELECT_ROLE, { role: 'ENVIRONMENTAL' }],
      ['SEAT_B', CLIENT_MESSAGE_TYPES.SELECT_ROLE, { role: 'BIOLOGICAL' }],
      ['SEAT_A', CLIENT_MESSAGE_TYPES.SET_LOBBY_READY, { ready: true }],
      ['SEAT_B', CLIENT_MESSAGE_TYPES.SET_LOBBY_READY, { ready: true }],
      [
        'SEAT_A',
        CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION,
        {
          interventionId: 'intervention.test.rollback-environment',
          typeId: 'intervention.environment.no-intervention',
          targetId: 'world',
          parameters: {},
        },
      ],
      [
        'SEAT_B',
        CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION,
        {
          interventionId: 'intervention.test.rollback-biology',
          typeId: 'intervention.biological.place-refuge',
          targetId: 'cell.study01.c0-r0',
          parameters: {},
        },
      ],
      ['SEAT_A', CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY, { ready: true }],
    ] as const) {
      expect(executeApplicationCommand(service, seatId, type, payload).accepted).toBe(true);
    }

    const projectionBeforeFailure = service.projection;
    const rejected = executeApplicationCommand(
      service,
      'SEAT_B',
      CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY,
      { ready: true },
    );
    expect(rejected).toMatchObject({
      accepted: false,
      response: {
        revision: projectionBeforeFailure.revision,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'The command could not be completed safely.',
          retryable: false,
        },
      },
    });
    expect(service.projection).toBe(projectionBeforeFailure);
    expect(service.projection.phase).toBe('OBSERVING');
    expect(service.projection.pendingInterventions.size).toBe(2);

    const blocked = executeApplicationCommand(
      service,
      'SEAT_A',
      CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS,
      { text: 'A blocked room cannot partially advance.', tags: ['rollback'] },
    );
    expect(blocked).toMatchObject({
      accepted: false,
      response: {
        revision: projectionBeforeFailure.revision,
        error: { code: 'INTERNAL_ERROR', retryable: false },
      },
    });
    expect(service.projection).toBe(projectionBeforeFailure);
  });

  it('runs create to day-4 outcome through real StateView and ClientProjection paths', async () => {
    await completeStudyAndCollectHashes();
  });

  it('deduplicates retries and restores the same private seat after a real transport drop', async () => {
    const pair = await createPair();
    try {
      await selectRolesAndReady(pair);
      await proposeDay(pair, 1);
      await advanceAndReflect(pair, 2);
      await continueStudy(pair);
      expect(pair.a.getSnapshot().phase).toBe('OBSERVING');
      await exerciseRetryAndReconnect(pair);
    } finally {
      await closePair(pair);
    }
  });

  it('releases an unassigned second seat and consumes its replacement reservation', async () => {
    const pair = await createPair();
    try {
      const firstSessionId = pair.connectorB.connection.room.sessionId;
      const revisionBeforeRelease = pair.a.getSnapshot().revision;
      await pair.b.disconnect();
      const released = await waitForProjection(pair.a, (state) => state.participants.size === 1);
      expect(released.revision).toBe(revisionBeforeRelease + 1);

      const replacement = await pair.api.joinExperiment(pair.inviteCode);
      expect(replacement).toMatchObject({
        experimentId: pair.experimentId,
        seatId: 'SEAT_B',
      });
      await pair.b.connect(replacement);
      const rejoined = await Promise.all([
        waitForProjection(pair.a, (state) => state.participants.size === 2),
        waitForProjection(pair.b, (state) => state.participants.size === 2),
      ]);
      expect(rejoined.map(({ revision }) => revision)).toEqual([
        released.revision + 1,
        released.revision + 1,
      ]);
      expect(pair.connectorB.connection.room.sessionId).not.toBe(firstSessionId);
    } finally {
      await closePair(pair);
    }
  });

  it('produces the same final authoritative state hash for the same seed and inputs', async () => {
    const first = await completeStudyAndCollectHashes();
    const second = await completeStudyAndCollectHashes();
    expect(second).toEqual(first);
    expect(second.at(-1)).toBe(FINAL_AUTHORITATIVE_STATE_HASH);
  });

  it('expires a dropped role-bound seat at the unchanged 120-second grace and clears registry', async () => {
    const pair = await createPair();
    await selectRolesAndReady(pair);
    const roomA = pair.connectorA.connection.room;
    roomA.reconnection.enabled = false;
    const roomPaused = new Promise<void>((resolve) => {
      pair.connectorB.connection.onMessage(SERVER_MESSAGE_TYPES.SESSION_NOTICE, (message) => {
        if (
          message !== null &&
          typeof message === 'object' &&
          'code' in message &&
          message.code === 'ROOM_PAUSED'
        ) {
          resolve();
        }
      });
    });

    let pausedRevision: number | undefined;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const revisionBeforeDrop = pair.b.getSnapshot().revision;
      const paused = waitForProjection(
        pair.b,
        (state) => state.peerPresence === 'PAUSED_PEER_ABSENT',
      );
      roomA.connection.close();
      pausedRevision = (await paused).revision;
      expect(pausedRevision).toBe(revisionBeforeDrop + 1);
      expect(pair.b.getSnapshot().phase).toBe('OBSERVING');
      await vi.advanceTimersByTimeAsync(120_000);
    } finally {
      vi.useRealTimers();
    }

    await roomPaused;
    const completed = await waitForProjection(pair.b, (state) => state.phase === 'COMPLETED');
    if (pausedRevision === undefined)
      throw new Error('The dropped-seat revision was not observed.');
    expect(completed.revision).toBe(pausedRevision + 1);
    await expect(pair.api.joinExperiment(pair.inviteCode)).rejects.toMatchObject({
      status: 401,
      protocolError: { code: 'CAPABILITY_INVALID' },
    });
    await closePair(pair);
  });

  it('stops active rooms consentfully without starting a reconnection window', async () => {
    const pair = await createPair();
    await selectRolesAndReady(pair);
    const left = Promise.all([
      new Promise<void>((resolve) => pair.connectorA.connection.onLeave(resolve)),
      new Promise<void>((resolve) => pair.connectorB.connection.onLeave(resolve)),
    ]);

    await application.stop();
    await left;

    expect(application.isReady()).toBe(false);
    expect(pair.storageA.values.size).toBe(0);
    expect(pair.storageB.values.size).toBe(0);
    expect(application.registry.beginSecondSeatReservation(pair.inviteCode)).toEqual({
      status: 'CAPABILITY_INVALID',
    });
  });
});
