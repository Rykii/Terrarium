import { describe, expect, it } from 'vitest';

import {
  CLIENT_MESSAGE_TYPES,
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  SERVER_MESSAGE_TYPES,
  STUDY_ID,
  type ClientMessageType,
  type LiveReconnectionToken,
  type SeatReservationV1,
  type TerrariumRoomStateProjection,
} from '@terrarium/game-protocol/client';

import {
  GameSessionClient,
  RoomContractMismatchError,
  SessionSnapshotUnavailableError,
  type GameSessionClientOptions,
} from './game-session-client';
import type { SessionStoragePort } from './live-credential';
import type { RoomConnection, RoomConnector } from './room-connection';

class MemorySessionStorage implements SessionStoragePort {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

class FakeRoom implements RoomConnection {
  readonly stateListeners = new Set<(state: TerrariumRoomStateProjection) => void>();
  readonly messageListeners = new Map<string, Set<(message: unknown) => void>>();
  readonly dropListeners = new Set<() => void>();
  readonly reconnectListeners = new Set<() => void>();
  readonly leaveListeners = new Set<() => void>();
  readonly sent: Array<readonly [ClientMessageType, unknown]> = [];
  maxEnqueuedMessages = 0;
  leaveCount = 0;
  disposeCount = 0;

  constructor(
    readonly state: TerrariumRoomStateProjection,
    public reconnectionToken: string,
  ) {}

  setMaxEnqueuedMessages(maximum: number): void {
    this.maxEnqueuedMessages = maximum;
  }

  onStateChange(listener: (state: TerrariumRoomStateProjection) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onMessage(type: string, listener: (message: unknown) => void): () => void {
    const listeners = this.messageListeners.get(type) ?? new Set();
    listeners.add(listener);
    this.messageListeners.set(type, listeners);
    return () => listeners.delete(listener);
  }

  onDrop(listener: () => void): () => void {
    this.dropListeners.add(listener);
    return () => this.dropListeners.delete(listener);
  }

  onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => this.reconnectListeners.delete(listener);
  }

  onLeave(listener: () => void): () => void {
    this.leaveListeners.add(listener);
    return () => this.leaveListeners.delete(listener);
  }

  send(type: ClientMessageType, command: unknown): void {
    this.sent.push([type, command]);
  }

  leave(): Promise<void> {
    this.leaveCount += 1;
    return Promise.resolve();
  }

  disposeForReplacement(): Promise<void> {
    this.disposeCount += 1;
    return Promise.resolve();
  }

  emitState(state: TerrariumRoomStateProjection = this.state): void {
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }

  emitMessage(type: string, message: unknown): void {
    for (const listener of this.messageListeners.get(type) ?? []) {
      listener(message);
    }
  }

  emitDrop(): void {
    for (const listener of this.dropListeners) {
      listener();
    }
  }

  emitReconnect(): void {
    for (const listener of this.reconnectListeners) {
      listener();
    }
  }

  get listenerCount(): number {
    let count =
      this.stateListeners.size +
      this.dropListeners.size +
      this.reconnectListeners.size +
      this.leaveListeners.size;
    for (const listeners of this.messageListeners.values()) {
      count += listeners.size;
    }
    return count;
  }
}

class FakeConnector implements RoomConnector {
  readonly consumeCalls: SeatReservationV1[] = [];
  readonly reconnectCalls: LiveReconnectionToken[] = [];
  readonly consumeResults: Array<Promise<RoomConnection>> = [];
  readonly reconnectResults: Array<Promise<RoomConnection>> = [];

  consumeSeatReservation(reservation: SeatReservationV1): Promise<RoomConnection> {
    this.consumeCalls.push(reservation);
    const result = this.consumeResults.shift();
    if (result === undefined) {
      throw new TypeError('No fake consume result');
    }
    return result;
  }

  reconnect(token: LiveReconnectionToken): Promise<RoomConnection> {
    this.reconnectCalls.push(token);
    const result = this.reconnectResults.shift();
    if (result === undefined) {
      throw new TypeError('No fake reconnect result');
    }
    return result;
  }
}

function state(
  revision = 1,
  overrides: Partial<
    Pick<TerrariumRoomStateProjection, 'contentHash' | 'engineContractVersion' | 'protocolVersion'>
  > = {},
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
      interventionCatalog: new Map(),
    },
    participants: new Map([
      [
        'SEAT_A',
        {
          seatId: 'SEAT_A',
          role: 'ENVIRONMENTAL',
          connection: 'CONNECTED',
          lobbyReady: false,
          advanceReady: false,
          watchComplete: false,
          continueReady: false,
          capacityRemaining: 2,
        },
      ],
    ]),
    publicWorld: {
      worldRevision: revision,
      cells: new Map(),
      weather: 'CLEAR',
      timeBand: 'MORNING',
    },
    pendingInterventions: new Map(),
    notebook: {
      hypotheses: new Map(),
      sharedObservations: new Map(),
      discoveredRelationshipIds: [],
    },
    playback: { playbackId: '', day: 1, status: 'NONE', events: [] },
    outcome: {
      status: 'NONE',
      outcome: 'INCONCLUSIVE',
      summary: '',
      reasonIds: [],
      abstractionIds: [],
      sourceIds: [],
    },
    environmentalPrivate: { reportRevision: revision, readings: [] },
    ...overrides,
  };
}

const seatReservation: SeatReservationV1 = {
  name: 'terrarium',
  sessionId: 'session-a',
  roomId: 'room-a',
};

function createClient(
  connector: RoomConnector,
  storage = new MemorySessionStorage(),
): GameSessionClient {
  const options: GameSessionClientOptions = {
    contentHash: 'content-hash',
    roomConnector: connector,
    sessionStorage: storage,
  };
  return new GameSessionClient(options);
}

function deferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
} {
  let resolvePromise: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });
  if (resolvePromise === undefined) {
    throw new TypeError('Failed to create deferred promise');
  }
  return { promise, resolve: resolvePromise };
}

describe('GameSessionClient', () => {
  it('stores and rotates the live credential with its trusted seat', async () => {
    const connector = new FakeConnector();
    const storage = new MemorySessionStorage();
    const room = new FakeRoom(state(), 'room-a:token-a');
    connector.consumeResults.push(Promise.resolve(room));
    const client = createClient(connector, storage);

    await client.connect({ experimentId: 'experiment-a', seatId: 'SEAT_A', seatReservation });

    expect(JSON.parse(storage.getItem('terrarium.live-session.experiment-a') ?? '')).toMatchObject({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: 'content-hash',
      experimentId: 'experiment-a',
      seatId: 'SEAT_A',
      reconnectionToken: 'room-a:token-a',
    });
    expect(room.maxEnqueuedMessages).toBe(4);
    expect(room.messageListeners.has(SERVER_MESSAGE_TYPES.SESSION_NOTICE)).toBe(true);

    room.reconnectionToken = 'room-a:token-b';
    room.emitReconnect();
    await Promise.resolve();
    expect(JSON.parse(storage.getItem('terrarium.live-session.experiment-a') ?? '')).toMatchObject({
      seatId: 'SEAT_A',
      reconnectionToken: 'room-a:token-b',
    });
  });

  it('publishes a new snapshot only when the room revision changes', async () => {
    const connector = new FakeConnector();
    const room = new FakeRoom(state(1), 'room-a:token-a');
    connector.consumeResults.push(Promise.resolve(room));
    const client = createClient(connector);
    let notifications = 0;
    const unsubscribe = client.subscribe(() => {
      notifications += 1;
    });
    await client.connect({ experimentId: 'experiment-a', seatId: 'SEAT_A', seatReservation });
    const first = client.getSnapshot();

    room.emitState(state(1));
    expect(client.getSnapshot()).toBe(first);
    expect(notifications).toBe(1);

    room.emitState(state(2));
    expect(client.getSnapshot()).not.toBe(first);
    expect(notifications).toBe(2);
    unsubscribe();
  });

  it('waits for the first reflected room state when join resolves before state decode', async () => {
    const connector = new FakeConnector();
    const undecodedState = {} as TerrariumRoomStateProjection;
    const room = new FakeRoom(undecodedState, 'room-a:token-a');
    connector.consumeResults.push(Promise.resolve(room));
    const client = createClient(connector);

    await expect(
      client.connect({ experimentId: 'experiment-a', seatId: 'SEAT_A', seatReservation }),
    ).resolves.toBeUndefined();
    expect(() => client.getSnapshot()).toThrow(SessionSnapshotUnavailableError);

    room.emitState(state());
    expect(client.getSnapshot().mySession.seatId).toBe('SEAT_A');
  });

  it('coalesces duplicate connect setup from a StrictMode effect cycle', async () => {
    const connector = new FakeConnector();
    const result = deferred<RoomConnection>();
    const room = new FakeRoom(state(), 'room-a:token-a');
    connector.consumeResults.push(result.promise);
    const client = createClient(connector);
    const reservation = {
      experimentId: 'experiment-a',
      seatId: 'SEAT_A',
      seatReservation,
    } as const;

    const first = client.connect(reservation);
    const duplicate = client.connect(reservation);
    result.resolve(room);
    await Promise.all([first, duplicate]);

    expect(connector.consumeCalls).toHaveLength(1);
    expect(room.listenerCount).toBeGreaterThan(0);
  });

  it('retries the identical command ID and resolves both callers from one acknowledgement', async () => {
    const connector = new FakeConnector();
    const room = new FakeRoom(state(), 'room-a:token-a');
    connector.consumeResults.push(Promise.resolve(room));
    const client = createClient(connector);
    await client.connect({ experimentId: 'experiment-a', seatId: 'SEAT_A', seatReservation });
    const command = {
      protocolVersion: PROTOCOL_VERSION,
      commandId: '123e4567-e89b-42d3-a456-426614174000',
      expectedRevision: 1,
      payload: { ready: true },
    } as const;

    const first = client.send(CLIENT_MESSAGE_TYPES.SET_LOBBY_READY, command);
    const retry = client.send(CLIENT_MESSAGE_TYPES.SET_LOBBY_READY, command);

    expect(room.sent).toHaveLength(2);
    expect(room.sent[0]?.[1]).toEqual(room.sent[1]?.[1]);
    room.emitMessage(SERVER_MESSAGE_TYPES.COMMAND_ACCEPTED, {
      commandId: command.commandId,
      revision: 2,
    });
    await expect(first).resolves.toEqual({ commandId: command.commandId, revision: 2 });
    await expect(retry).resolves.toEqual({ commandId: command.commandId, revision: 2 });
  });

  it('replaces all owned room listeners during manual reconnect', async () => {
    const connector = new FakeConnector();
    const roomOne = new FakeRoom(state(1), 'room-a:token-a');
    const roomTwo = new FakeRoom(state(2), 'room-a:token-b');
    connector.consumeResults.push(Promise.resolve(roomOne));
    connector.reconnectResults.push(Promise.resolve(roomTwo));
    const client = createClient(connector);
    await client.connect({ experimentId: 'experiment-a', seatId: 'SEAT_A', seatReservation });
    expect(client.getSnapshot().revision).toBe(1);

    await expect(client.reconnect('experiment-a')).resolves.toBe(true);

    expect(connector.reconnectCalls).toEqual(['room-a:token-a']);
    expect(roomOne.disposeCount).toBe(1);
    expect(roomOne.listenerCount).toBe(0);
    expect(roomTwo.listenerCount).toBeGreaterThan(0);
    expect(client.getSnapshot().revision).toBe(2);
  });

  it('handles the StrictMode connect-disconnect-connect race without leaking a room', async () => {
    const connector = new FakeConnector();
    const firstResult = deferred<RoomConnection>();
    const staleRoom = new FakeRoom(state(1), 'room-a:token-stale');
    const activeRoom = new FakeRoom(state(2), 'room-a:token-current');
    connector.consumeResults.push(firstResult.promise, Promise.resolve(activeRoom));
    const client = createClient(connector);
    const reservation = {
      experimentId: 'experiment-a',
      seatId: 'SEAT_A',
      seatReservation,
    } as const;

    const firstConnect = client.connect(reservation);
    await client.disconnect();
    const secondConnect = client.connect(reservation);
    firstResult.resolve(staleRoom);
    await Promise.all([firstConnect, secondConnect]);

    expect(connector.consumeCalls).toHaveLength(2);
    expect(staleRoom.disposeCount).toBe(1);
    expect(staleRoom.listenerCount).toBe(0);
    expect(client.getSnapshot().revision).toBe(2);

    await client.disconnect();
    await client.disconnect();
    expect(activeRoom.leaveCount).toBe(1);
    expect(activeRoom.listenerCount).toBe(0);
  });

  it('rejects a room whose precise deployment contract differs', async () => {
    const connector = new FakeConnector();
    const storage = new MemorySessionStorage();
    const room = new FakeRoom(state(1, { contentHash: 'other-content' }), 'room-a:token-a');
    connector.consumeResults.push(Promise.resolve(room));
    const client = createClient(connector, storage);
    await client.connect({ experimentId: 'experiment-a', seatId: 'SEAT_A', seatReservation });
    room.emitState();

    expect(() => client.getSnapshot()).toThrow(RoomContractMismatchError);
    expect(room.leaveCount).toBe(1);
    expect(room.listenerCount).toBe(0);
    expect(storage.getItem('terrarium.live-session.experiment-a')).toBeNull();
  });
});
