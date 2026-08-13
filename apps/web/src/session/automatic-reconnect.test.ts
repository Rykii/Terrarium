import { Protocol, Room, SchemaSerializer } from '@colyseus/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { installAutomaticReconnectDecoderReset } from './automatic-reconnect';

interface PrivateReports {
  reports: string[];
}

interface TestProjectionStateShape {
  revision: number;
  publicWorld: {
    cells: Array<{
      cellId: string;
      visibleEntityGroups: Array<{ groupId: string }>;
    }>;
  };
  environmentalPrivate?: PrivateReports;
  biologicalPrivate?: PrivateReports;
}

class TestProjectionState implements TestProjectionStateShape {
  revision = 0;
  publicWorld = { cells: [] } as TestProjectionStateShape['publicWorld'];
  environmentalPrivate?: PrivateReports;
  biologicalPrivate?: PrivateReports;
}

class AdditiveFullStateDecoder {
  readonly root = { clearRefs: vi.fn() };

  constructor(readonly state: TestProjectionState) {}

  decode(bytes: Uint8Array, iterator: { offset: number } = { offset: 0 }): void {
    const incoming = JSON.parse(
      new TextDecoder().decode(bytes.subarray(iterator.offset)),
    ) as TestProjectionStateShape;

    this.state.revision = incoming.revision;
    this.state.publicWorld = structuredClone(incoming.publicWorld);
    if (incoming.environmentalPrivate !== undefined) {
      this.state.environmentalPrivate ??= { reports: [] };
      this.state.environmentalPrivate.reports.push(...incoming.environmentalPrivate.reports);
    }
    if (incoming.biologicalPrivate !== undefined) {
      this.state.biologicalPrivate ??= { reports: [] };
      this.state.biologicalPrivate.reports.push(...incoming.biologicalPrivate.reports);
    }
  }
}

function createSerializer(): SchemaSerializer {
  const serializer = new SchemaSerializer();
  const state = new TestProjectionState();
  serializer.state = state;
  serializer.decoder = new AdditiveFullStateDecoder(
    state,
  ) as unknown as SchemaSerializer['decoder'];
  return serializer;
}

function joinPacket(reconnectionToken: string): Uint8Array {
  const token = new TextEncoder().encode(reconnectionToken);
  const serializerId = new TextEncoder().encode('schema');
  return Uint8Array.of(
    Protocol.JOIN_ROOM,
    token.byteLength,
    ...token,
    serializerId.byteLength,
    ...serializerId,
  );
}

function statePacket(state: TestProjectionStateShape): Uint8Array {
  const body = new TextEncoder().encode(JSON.stringify(state));
  return Uint8Array.of(Protocol.ROOM_STATE, ...body);
}

function receive(room: Room<unknown, TestProjectionState>, packet: Uint8Array): void {
  const receivableRoom = room as unknown as {
    onMessageCallback(event: { data: ArrayBuffer }): void;
  };
  receivableRoom.onMessageCallback({ data: packet.slice().buffer });
}

function dropAndRunAutomaticReconnect(room: Room<unknown, TestProjectionState>): void {
  const reconnectingRoom = room as unknown as {
    handleReconnection(code: number, reason: string): void;
  };
  room.onDrop.invoke(1006, 'network interruption');
  reconnectingRoom.handleReconnection(1006, 'network interruption');
  vi.runOnlyPendingTimers();
}

function fullState(role: 'ENVIRONMENTAL' | 'BIOLOGICAL'): TestProjectionStateShape {
  const privateReports = {
    reports: ['report-a', 'report-b', 'report-c'],
  };
  return {
    revision: 7,
    publicWorld: {
      cells: [
        {
          cellId: 'cell-a',
          visibleEntityGroups: [{ groupId: 'group-a' }],
        },
      ],
    },
    ...(role === 'ENVIRONMENTAL'
      ? { environmentalPrivate: privateReports }
      : { biologicalPrivate: privateReports }),
  };
}

function visibleReports(
  state: TestProjectionState,
  role: 'ENVIRONMENTAL' | 'BIOLOGICAL',
): string[] | undefined {
  return role === 'ENVIRONMENTAL'
    ? state.environmentalPrivate?.reports
    : state.biologicalPrivate?.reports;
}

describe('automatic Colyseus reconnection decoder reset', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(['ENVIRONMENTAL', 'BIOLOGICAL'] as const)(
    'decodes repeated full state for the %s view into a fresh state without losing Room signals',
    (role) => {
      vi.useFakeTimers();
      vi.spyOn(console, 'info').mockImplementation(() => undefined);
      const room = new Room<unknown, TestProjectionState>('terrarium');
      const reconnect = vi.fn();
      const send = vi.fn();
      (room as unknown as { roomId: string }).roomId = 'room-a';
      (room as unknown as { connection: unknown }).connection = { reconnect, send };
      (room as unknown as { serializer: SchemaSerializer }).serializer = createSerializer();
      room.reconnection.delay = 0;
      room.reconnection.minDelay = 0;
      room.reconnection.maxDelay = 0;
      room.reconnection.minUptime = 0;

      const payload = fullState(role);
      receive(room, joinPacket('token-a'));
      receive(room, statePacket(payload));
      expect(visibleReports(room.state, role)).toHaveLength(3);

      const stateChanges: TestProjectionState[] = [];
      const drops = vi.fn();
      const reconnects = vi.fn();
      room.onStateChange((state) => stateChanges.push(state));
      room.onDrop(drops);
      room.onReconnect(reconnects);
      const removeReset = installAutomaticReconnectDecoderReset(room);

      for (const token of ['token-b', 'token-c']) {
        const previousSerializer = room.serializer as unknown as SchemaSerializer;
        const previousDecoder = previousSerializer.decoder as unknown as AdditiveFullStateDecoder;

        dropAndRunAutomaticReconnect(room);
        receive(room, joinPacket(token));
        receive(room, statePacket(payload));

        expect(previousDecoder.root.clearRefs).toHaveBeenCalledOnce();
        expect(room.serializer).not.toBe(previousSerializer);
        expect(room.state).not.toBe(previousSerializer.state);
        expect(visibleReports(room.state, role)).toEqual(['report-a', 'report-b', 'report-c']);
        expect(room.state.publicWorld.cells[0]).toEqual({
          cellId: 'cell-a',
          visibleEntityGroups: [{ groupId: 'group-a' }],
        });
        expect(
          role === 'ENVIRONMENTAL' ? room.state.biologicalPrivate : room.state.environmentalPrivate,
        ).toBeUndefined();
      }

      expect(reconnect).toHaveBeenNthCalledWith(1, {
        reconnectionToken: 'token-a',
        skipHandshake: true,
      });
      expect(reconnect).toHaveBeenNthCalledWith(2, {
        reconnectionToken: 'token-b',
        skipHandshake: true,
      });
      expect(drops).toHaveBeenCalledTimes(2);
      expect(reconnects).toHaveBeenCalledTimes(2);
      expect(stateChanges).toHaveLength(2);
      removeReset();
    },
  );
});
