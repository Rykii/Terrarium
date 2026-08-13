import { Client, type Room as SdkRoom, type SeatReservation } from '@colyseus/sdk';
import {
  TerrariumRoomState,
  type ClientMessageType,
  type LiveReconnectionToken,
  type SeatReservationV1,
  type TerrariumRoomStateProjection,
} from '@terrarium/game-protocol';

import type { RoomConnection, RoomConnector } from '../../apps/web/src/session/room-connection.js';
import { installAutomaticReconnectDecoderReset } from '../../apps/web/src/session/automatic-reconnect.js';
import type { SessionStoragePort } from '../../apps/web/src/session/live-credential.js';

type LiveSdkRoom = SdkRoom<unknown, TerrariumRoomState>;

function sdkReservation(reservation: SeatReservationV1): SeatReservation {
  return {
    name: reservation.name,
    sessionId: reservation.sessionId,
    roomId: reservation.roomId,
    ...(reservation.publicAddress === undefined
      ? {}
      : { publicAddress: reservation.publicAddress }),
    ...(reservation.processId === undefined ? {} : { processId: reservation.processId }),
    ...(reservation.reconnectionToken === undefined
      ? {}
      : { reconnectionToken: reservation.reconnectionToken }),
    ...(reservation.devMode === undefined ? {} : { devMode: reservation.devMode }),
  };
}

class InspectableRoomConnection implements RoomConnection {
  readonly #removeAutomaticReconnectDecoderReset: () => void;

  constructor(readonly room: LiveSdkRoom) {
    this.#removeAutomaticReconnectDecoderReset = installAutomaticReconnectDecoderReset(room);
  }

  get state(): TerrariumRoomStateProjection {
    return this.room.state as unknown as TerrariumRoomStateProjection;
  }

  get reconnectionToken(): string {
    return this.room.reconnectionToken;
  }

  setMaxEnqueuedMessages(maximum: number): void {
    this.room.reconnection.maxEnqueuedMessages = maximum;
  }

  onStateChange(listener: (state: TerrariumRoomStateProjection) => void): () => void {
    const decodedListener = (state: TerrariumRoomState): void => {
      listener(state as unknown as TerrariumRoomStateProjection);
    };
    this.room.onStateChange(decodedListener);
    return () => this.room.onStateChange.remove(decodedListener);
  }

  onMessage(type: string, listener: (message: unknown) => void): () => void {
    const room = this.room as unknown as {
      onMessage(messageType: string, callback: (message: unknown) => void): () => void;
    };
    return room.onMessage(type, listener);
  }

  onDrop(listener: () => void): () => void {
    this.room.onDrop(listener);
    return () => this.room.onDrop.remove(listener);
  }

  onReconnect(listener: () => void): () => void {
    this.room.onReconnect(listener);
    return () => this.room.onReconnect.remove(listener);
  }

  onLeave(listener: () => void): () => void {
    this.room.onLeave(listener);
    return () => this.room.onLeave.remove(listener);
  }

  send(type: ClientMessageType, command: unknown): void {
    const room = this.room as unknown as {
      send(messageType: string, payload: unknown): void;
    };
    room.send(type, command);
  }

  async leave(): Promise<void> {
    this.#removeAutomaticReconnectDecoderReset();
    await this.room.leave(true);
  }

  async disposeForReplacement(): Promise<void> {
    this.#removeAutomaticReconnectDecoderReset();
    this.room.reconnection.enabled = false;
    await this.room.leave(false);
  }
}

/** Real SDK connector with an inspection seam for decoded StateView and transport lifecycle. */
export class InspectableRoomConnector implements RoomConnector {
  readonly #client: Client;
  #connection: InspectableRoomConnection | undefined;

  constructor(endpoint: string) {
    this.#client = new Client(endpoint);
  }

  get connection(): InspectableRoomConnection {
    if (this.#connection === undefined) {
      throw new Error('The test connector has no active room.');
    }
    return this.#connection;
  }

  async consumeSeatReservation(reservation: SeatReservationV1): Promise<RoomConnection> {
    const room = await this.#client.consumeSeatReservation(
      sdkReservation(reservation),
      TerrariumRoomState,
    );
    const connection = new InspectableRoomConnection(room);
    this.#connection = connection;
    return connection;
  }

  async reconnect(token: LiveReconnectionToken): Promise<RoomConnection> {
    const room = await this.#client.reconnect(token, TerrariumRoomState);
    const connection = new InspectableRoomConnection(room);
    this.#connection = connection;
    return connection;
  }
}

export class MemorySessionStorage implements SessionStoragePort {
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

  reconnectionToken(experimentId: string): string {
    const raw = this.values.get(`terrarium.live-session.${encodeURIComponent(experimentId)}`);
    if (raw === undefined) throw new Error('The live credential is missing.');
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      !('reconnectionToken' in parsed) ||
      typeof parsed.reconnectionToken !== 'string'
    ) {
      throw new Error('The live credential is malformed.');
    }
    return parsed.reconnectionToken;
  }
}
