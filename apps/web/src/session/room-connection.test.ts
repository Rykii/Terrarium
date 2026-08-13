import { Room, SchemaSerializer } from '@colyseus/sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ColyseusRoomConnector, type RoomConnection } from './room-connection';

const sdkClient = vi.hoisted(() => ({
  consumeResult: undefined as Promise<unknown> | undefined,
}));

vi.mock('@colyseus/sdk', async (importOriginal) => {
  const original = await importOriginal<typeof import('@colyseus/sdk')>();
  return {
    ...original,
    Client: class {
      consumeSeatReservation(): Promise<unknown> {
        if (sdkClient.consumeResult === undefined) {
          throw new TypeError('Missing mocked room');
        }
        return sdkClient.consumeResult;
      }
    },
  };
});

let stateConstructionCount = 0;

class TestState {
  constructor() {
    stateConstructionCount += 1;
  }
}

class TestDecoder {
  readonly root = { clearRefs: vi.fn() };

  constructor(readonly state: TestState) {}
}

function createRoom(): Room<unknown, TestState> {
  const room = new Room<unknown, TestState>('terrarium');
  const state = new TestState();
  const serializer = new SchemaSerializer();
  serializer.state = state;
  serializer.decoder = new TestDecoder(state) as unknown as SchemaSerializer['decoder'];
  (room as unknown as { serializer: SchemaSerializer }).serializer = serializer;
  room.leave = vi.fn().mockResolvedValue(4000);
  return room;
}

async function connect(room: Room<unknown, TestState>): Promise<RoomConnection> {
  sdkClient.consumeResult = Promise.resolve(room);
  return new ColyseusRoomConnector().consumeSeatReservation({
    name: 'terrarium',
    roomId: 'room-a',
    sessionId: 'session-a',
  });
}

describe('ColyseusRoomConnector automatic reconnect lifecycle', () => {
  beforeEach(() => {
    sdkClient.consumeResult = undefined;
    stateConstructionCount = 0;
  });

  it.each([
    ['consented leave', 'leave', true],
    ['manual replacement', 'disposeForReplacement', false],
  ] as const)(
    'installs one decoder reset and removes it on %s',
    async (_label, method, consented) => {
      const room = createRoom();
      const connection = await connect(room);
      const initialSerializer = room.serializer as unknown as SchemaSerializer;
      const initialDecoder = initialSerializer.decoder as unknown as TestDecoder;

      room.onDrop.invoke(1006, 'network interruption');

      expect(initialDecoder.root.clearRefs).toHaveBeenCalledOnce();
      expect(room.serializer).not.toBe(initialSerializer);
      expect(stateConstructionCount).toBe(2);

      await connection[method]();
      const serializerAfterCleanup = room.serializer;
      room.onDrop.invoke(1006, 'after cleanup');

      expect(room.serializer).toBe(serializerAfterCleanup);
      expect(room.leave).toHaveBeenCalledOnce();
      expect(room.leave).toHaveBeenCalledWith(consented);
      expect(room.reconnection.enabled).toBe(method === 'leave');
    },
  );
});
