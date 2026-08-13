import { Client, type Room, type SeatReservation } from '@colyseus/sdk';
import {
  type ClientMessageType,
  type LiveReconnectionToken,
  type SeatReservationV1,
  type TerrariumRoomStateProjection,
} from '@terrarium/game-protocol/client';

import { installAutomaticReconnectDecoderReset } from './automatic-reconnect';

export interface RoomConnection {
  readonly state: TerrariumRoomStateProjection;
  readonly reconnectionToken: string;
  setMaxEnqueuedMessages(maximum: number): void;
  onStateChange(listener: (state: TerrariumRoomStateProjection) => void): () => void;
  onMessage(type: string, listener: (message: unknown) => void): () => void;
  onDrop(listener: () => void): () => void;
  onReconnect(listener: () => void): () => void;
  onLeave(listener: () => void): () => void;
  send(type: ClientMessageType, command: unknown): void;
  leave(): Promise<void>;
  disposeForReplacement(): Promise<void>;
}

export interface RoomConnector {
  consumeSeatReservation(reservation: SeatReservationV1): Promise<RoomConnection>;
  reconnect(token: LiveReconnectionToken): Promise<RoomConnection>;
}

type SdkRoom = Room<unknown, TerrariumRoomStateProjection>;

function toSdkSeatReservation(reservation: SeatReservationV1): SeatReservation {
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

class SdkRoomConnection implements RoomConnection {
  readonly #removeAutomaticReconnectDecoderReset: () => void;

  constructor(private readonly room: SdkRoom) {
    this.#removeAutomaticReconnectDecoderReset = installAutomaticReconnectDecoderReset(room);
  }

  get state(): TerrariumRoomStateProjection {
    return this.room.state;
  }

  get reconnectionToken(): string {
    return this.room.reconnectionToken;
  }

  setMaxEnqueuedMessages(maximum: number): void {
    this.room.reconnection.maxEnqueuedMessages = maximum;
  }

  onStateChange(listener: (state: TerrariumRoomStateProjection) => void): () => void {
    this.room.onStateChange(listener);
    return () => this.room.onStateChange.remove(listener);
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

export class ColyseusRoomConnector implements RoomConnector {
  readonly #client: Client;

  constructor(endpoint?: string) {
    this.#client = endpoint === undefined ? new Client() : new Client(endpoint);
  }

  async consumeSeatReservation(reservation: SeatReservationV1): Promise<RoomConnection> {
    const room = await this.#client.consumeSeatReservation<TerrariumRoomStateProjection>(
      toSdkSeatReservation(reservation),
    );
    return new SdkRoomConnection(room);
  }

  async reconnect(token: LiveReconnectionToken): Promise<RoomConnection> {
    const room = await this.#client.reconnect<TerrariumRoomStateProjection>(token);
    return new SdkRoomConnection(room);
  }
}
