import {
  clientCommandSchemas,
  commandAcceptedSchema,
  commandRejectedSchema,
  ENGINE_CONTRACT_VERSION,
  liveConnectionContractV1Schema,
  liveReconnectionTokenSchema,
  PROTOCOL_VERSION,
  SERVER_MESSAGE_TYPES,
  sessionNoticeSchema,
  type ClientCommandFor,
  type ClientMessageType,
  type ClientProjection,
  type CommandResult,
  type CreateExperimentResponse,
  type JoinExperimentResponse,
  type LiveConnectionContractV1,
  type SeatId,
  type TerrariumRoomStateProjection,
} from '@terrarium/game-protocol/client';

import { ClientProjectionCache } from '../projection';
import { LiveCredentialStore, type SessionStoragePort } from './live-credential';
import { ColyseusRoomConnector, type RoomConnection, type RoomConnector } from './room-connection';

const MAX_ENQUEUED_MESSAGES = 4;

type ReservationSession = Pick<
  CreateExperimentResponse | JoinExperimentResponse,
  'experimentId' | 'seatId' | 'seatReservation'
>;

interface PendingCommand {
  readonly serializedCommand: string;
  readonly promise: Promise<CommandResult>;
  readonly resolve: (result: CommandResult) => void;
  readonly reject: (reason: Error) => void;
}

interface ActiveRoom {
  readonly experimentId: string;
  readonly seatId: SeatId;
  readonly room: RoomConnection;
  readonly removeListeners: () => void;
}

export interface GameSessionClientOptions {
  readonly contentHash: string;
  readonly endpoint?: string;
  readonly roomConnector?: RoomConnector;
  readonly sessionStorage?: SessionStoragePort;
}

export class SessionSnapshotUnavailableError extends Error {
  constructor() {
    super('No visible room projection is currently available');
    this.name = 'SessionSnapshotUnavailableError';
  }
}

export class RoomContractMismatchError extends Error {
  constructor() {
    super('The room does not match the web protocol, engine, and content contract');
    this.name = 'RoomContractMismatchError';
  }
}

export class SessionDisconnectedError extends Error {
  constructor() {
    super('The live room is not connected');
    this.name = 'SessionDisconnectedError';
  }
}

export class CommandIdConflictError extends Error {
  constructor() {
    super('A pending command ID cannot be reused with different command data');
    this.name = 'CommandIdConflictError';
  }
}

function getBrowserSessionStorage(): SessionStoragePort {
  if (globalThis.sessionStorage === undefined) {
    throw new TypeError('GameSessionClient requires browser sessionStorage');
  }
  return globalThis.sessionStorage;
}

function createPendingCommand(serializedCommand: string): PendingCommand {
  let resolvePromise: ((result: CommandResult) => void) | undefined;
  let rejectPromise: ((reason: Error) => void) | undefined;
  const promise = new Promise<CommandResult>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  if (resolvePromise === undefined || rejectPromise === undefined) {
    throw new TypeError('Failed to initialize pending command');
  }
  return {
    serializedCommand,
    promise,
    resolve: resolvePromise,
    reject: rejectPromise,
  };
}

export class GameSessionClient {
  readonly #contract: LiveConnectionContractV1;
  readonly #connector: RoomConnector;
  readonly #credentialStore: LiveCredentialStore;
  readonly #projectionCache = new ClientProjectionCache();
  readonly #listeners = new Set<() => void>();
  readonly #pendingCommands = new Map<string, PendingCommand>();

  #activeRoom: ActiveRoom | undefined;
  #snapshot: ClientProjection | undefined;
  #snapshotError: Error | undefined;
  #connecting: { readonly key: string; readonly promise: Promise<void> } | undefined;
  #operation = 0;
  #connected = false;

  constructor(options: GameSessionClientOptions) {
    this.#contract = liveConnectionContractV1Schema.parse({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: options.contentHash,
    });
    this.#connector = options.roomConnector ?? new ColyseusRoomConnector(options.endpoint);
    this.#credentialStore = new LiveCredentialStore(
      options.sessionStorage ?? getBrowserSessionStorage(),
      this.#contract,
    );
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  getSnapshot(): ClientProjection {
    if (this.#snapshotError !== undefined) {
      throw this.#snapshotError;
    }
    if (this.#snapshot === undefined) {
      throw new SessionSnapshotUnavailableError();
    }
    return this.#snapshot;
  }

  connect(reservation: ReservationSession): Promise<void> {
    const key = JSON.stringify([
      reservation.experimentId,
      reservation.seatId,
      reservation.seatReservation.roomId,
    ]);
    if (
      this.#activeRoom?.experimentId === reservation.experimentId &&
      this.#activeRoom.seatId === reservation.seatId &&
      this.#connected
    ) {
      return Promise.resolve();
    }
    if (this.#connecting?.key === key) {
      return this.#connecting.promise;
    }

    const operation = ++this.#operation;
    const promise = this.replaceRoom(operation, reservation.experimentId, reservation.seatId, () =>
      this.#connector.consumeSeatReservation(reservation.seatReservation),
    );
    this.#connecting = { key, promise };
    const clearConnecting = (): void => {
      if (this.#connecting?.promise === promise) {
        this.#connecting = undefined;
      }
    };
    void promise.then(clearConnecting, clearConnecting);
    return promise;
  }

  reconnect(experimentId: string): Promise<boolean> {
    const credential = this.#credentialStore.read(experimentId);
    if (credential === undefined) {
      return Promise.resolve(false);
    }

    const operation = ++this.#operation;
    return this.replaceRoom(operation, experimentId, credential.seatId, () =>
      this.#connector.reconnect(credential.reconnectionToken),
    ).then(
      () => true,
      (error: unknown) => {
        if (operation === this.#operation) {
          this.#credentialStore.remove(experimentId);
        }
        throw error;
      },
    );
  }

  async disconnect(): Promise<void> {
    ++this.#operation;
    this.#connecting = undefined;
    const active = this.detachActiveRoom();
    if (active === undefined) {
      return;
    }
    this.#credentialStore.remove(active.experimentId);
    await active.room.leave();
  }

  send<TType extends ClientMessageType>(
    type: TType,
    command: ClientCommandFor<TType>,
  ): Promise<CommandResult> {
    const active = this.#activeRoom;
    if (active === undefined || !this.#connected) {
      return Promise.reject(new SessionDisconnectedError());
    }

    const parsed = clientCommandSchemas[type].parse(command) as ClientCommandFor<TType>;
    const serializedCommand = JSON.stringify({ type, command: parsed });
    const existing = this.#pendingCommands.get(parsed.commandId);
    if (existing !== undefined) {
      if (existing.serializedCommand !== serializedCommand) {
        return Promise.reject(new CommandIdConflictError());
      }
      active.room.send(type, parsed);
      return existing.promise;
    }

    const pending = createPendingCommand(serializedCommand);
    this.#pendingCommands.set(parsed.commandId, pending);
    active.room.send(type, parsed);
    return pending.promise;
  }

  private async replaceRoom(
    operation: number,
    experimentId: string,
    seatId: SeatId,
    connect: () => Promise<RoomConnection>,
  ): Promise<void> {
    const previous = this.detachActiveRoom();
    if (previous !== undefined) {
      this.#credentialStore.remove(previous.experimentId);
      await previous.room.disposeForReplacement();
    }
    if (operation !== this.#operation) {
      return;
    }

    const room = await connect();
    if (operation !== this.#operation) {
      await room.disposeForReplacement();
      return;
    }

    try {
      this.attachRoom(experimentId, seatId, room);
    } catch (error) {
      if (this.#activeRoom?.room === room) {
        this.detachActiveRoom();
      }
      this.#credentialStore.remove(experimentId);
      await room.leave();
      throw error;
    }
  }

  private attachRoom(experimentId: string, seatId: SeatId, room: RoomConnection): void {
    room.setMaxEnqueuedMessages(MAX_ENQUEUED_MESSAGES);
    this.#connected = true;
    this.#snapshotError = undefined;
    this.#projectionCache.clear();

    const removers = [
      room.onStateChange((state) => this.acceptState(state, seatId)),
      room.onMessage(SERVER_MESSAGE_TYPES.COMMAND_ACCEPTED, (message) => {
        const parsed = commandAcceptedSchema.safeParse(message);
        if (parsed.success) {
          this.resolveCommand(parsed.data.commandId, parsed.data);
        }
      }),
      room.onMessage(SERVER_MESSAGE_TYPES.COMMAND_REJECTED, (message) => {
        const parsed = commandRejectedSchema.safeParse(message);
        if (parsed.success && parsed.data.commandId !== undefined) {
          this.resolveCommand(parsed.data.commandId, parsed.data);
        }
      }),
      room.onMessage(SERVER_MESSAGE_TYPES.SESSION_NOTICE, (message) => {
        sessionNoticeSchema.safeParse(message);
      }),
      room.onDrop(() => {
        this.#connected = false;
      }),
      room.onReconnect(() => {
        this.#connected = true;
        queueMicrotask(() => {
          if (this.#activeRoom?.room === room) {
            this.storeCredential(experimentId, seatId, room.reconnectionToken);
          }
        });
      }),
      room.onLeave(() => {
        if (this.#activeRoom?.room === room) {
          this.#credentialStore.remove(experimentId);
          this.detachActiveRoom();
        }
      }),
    ];
    const removeListeners = (): void => {
      for (const remove of removers.splice(0)) {
        remove();
      }
    };
    this.#activeRoom = { experimentId, seatId, room, removeListeners };
    this.storeCredential(experimentId, seatId, room.reconnectionToken);

    // The SDK resolves the seat reservation after JOIN_ROOM, before the first
    // ROOM_STATE frame has necessarily populated the reflected root fields.
    if (room.state.participants?.has(seatId) === true) {
      this.acceptState(room.state, seatId);
    }
  }

  private acceptState(state: TerrariumRoomStateProjection, seatId: SeatId): void {
    try {
      this.assertRoomContract(state);
    } catch {
      const mismatch = new RoomContractMismatchError();
      const active = this.detachActiveRoom(mismatch);
      if (active === undefined) {
        this.#snapshot = undefined;
        this.#snapshotError = mismatch;
        this.emitChange();
        return;
      }
      this.#credentialStore.remove(active.experimentId);
      void active.room.leave();
      return;
    }

    try {
      const nextSnapshot = this.#projectionCache.project(state, seatId);
      if (nextSnapshot !== this.#snapshot) {
        this.#snapshot = nextSnapshot;
        this.#snapshotError = undefined;
        this.emitChange();
      }
    } catch (error) {
      this.#snapshotError = error instanceof Error ? error : new TypeError('Projection failed');
      this.#snapshot = undefined;
      this.emitChange();
    }
  }

  private storeCredential(experimentId: string, seatId: SeatId, token: string): void {
    const parsedToken = liveReconnectionTokenSchema.parse(token);
    this.#credentialStore.write({
      ...this.#contract,
      experimentId,
      seatId,
      reconnectionToken: parsedToken,
    });
  }

  private assertRoomContract(state: TerrariumRoomStateProjection): void {
    if (
      state.protocolVersion !== this.#contract.protocolVersion ||
      state.engineContractVersion !== this.#contract.engineContractVersion ||
      state.contentHash !== this.#contract.contentHash
    ) {
      throw new RoomContractMismatchError();
    }
  }

  private resolveCommand(commandId: string, result: CommandResult): void {
    const pending = this.#pendingCommands.get(commandId);
    if (pending === undefined) {
      return;
    }
    this.#pendingCommands.delete(commandId);
    pending.resolve(result);
  }

  private detachActiveRoom(snapshotError?: Error): ActiveRoom | undefined {
    const active = this.#activeRoom;
    if (active === undefined) {
      return undefined;
    }
    this.#activeRoom = undefined;
    this.#connected = false;
    active.removeListeners();
    this.#projectionCache.clear();
    this.#snapshot = undefined;
    this.#snapshotError = snapshotError;
    for (const pending of this.#pendingCommands.values()) {
      pending.reject(new SessionDisconnectedError());
    }
    this.#pendingCommands.clear();
    this.emitChange();
    return active;
  }

  private emitChange(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
