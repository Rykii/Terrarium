import { randomBytes } from 'node:crypto';

import type { CompiledContentBundle } from '@terrarium/game-content';
import {
  CLIENT_MESSAGE_TYPES,
  ENGINE_CONTRACT_VERSION,
  LIVE_RECONNECT_GRACE_SECONDS,
  PROTOCOL_VERSION,
  SERVER_MESSAGE_TYPES,
  STUDY_ID,
  TerrariumRoomState,
  bindStateViewRole,
  clientCommandSchema,
  commandRejectedSchema,
  createUnassignedStateView,
  getStateViewRole,
  type ClientCommand,
  type CommandRejected,
  type ObserverRole,
  type SeatId,
} from '@terrarium/game-protocol';
import type { AcceptedIntervention, SimulationSeed } from '@terrarium/simulation-core';
import {
  ErrorCode,
  Room,
  ServerError,
  defineRoom,
  type Client,
  type RegisteredHandler,
} from '@colyseus/core';
import { z } from 'zod';

import {
  RoomApplicationService,
  type AcceptedInterventionMappingInput,
  type RoomApplicationServiceOptions,
} from '../application/index.js';
import { commitProjection } from '../projections/index.js';

export const TERRARIUM_ROOM_NAME = 'terrarium' as const;
export const WATCH_PLAYBACK_TIMEOUT_MS = 60_000 as const;

const roomConnectionOptionsSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  engineContractVersion: z.literal(ENGINE_CONTRACT_VERSION),
  contentHash: z.string().min(1).max(128),
  studyId: z.literal(STUDY_ID),
  seatId: z.enum(['SEAT_A', 'SEAT_B']),
  experimentId: z.string().min(1).max(128).optional(),
});

export type TerrariumRoomConnectionOptions = z.infer<typeof roomConnectionOptionsSchema>;

interface TerrariumClientData {
  readonly seatId: SeatId;
  role?: ObserverRole;
}

type TerrariumClient = Client<{
  userData: TerrariumClientData;
  messages: Record<string, unknown>;
}>;

interface TerrariumRoomTypeOptions {
  state: TerrariumRoomState;
  client: TerrariumClient;
}

/** Narrow integration boundary implemented by WP-15 with the WP-08 registry. */
export interface LiveExperimentLifecyclePort {
  markSecondSeatOccupied(experimentId: string): boolean;
  releaseUnoccupiedSecondSeat(experimentId: string): boolean;
  removeExperiment(experimentId: string): boolean;
}

export interface TerrariumRoomDependencies {
  readonly bundle: CompiledContentBundle;
  readonly lifecycle: LiveExperimentLifecyclePort;
  readonly mapAcceptedInterventions: (
    interventions: readonly AcceptedInterventionMappingInput[],
  ) => readonly AcceptedIntervention[];
  readonly createSeed?: () => SimulationSeed;
  readonly resolve?: RoomApplicationServiceOptions['resolve'];
}

function createSeed(): SimulationSeed {
  return randomBytes(16).toString('hex');
}

function invalidPayloadRejection(message: unknown, revision: number): CommandRejected {
  const commandIdCandidate =
    message !== null && typeof message === 'object' && 'commandId' in message
      ? (message as { commandId?: unknown }).commandId
      : undefined;
  const commandId = z.uuidv4().safeParse(commandIdCandidate);
  return commandRejectedSchema.parse({
    ...(commandId.success ? { commandId: commandId.data } : {}),
    revision,
    error: {
      code: 'INVALID_PAYLOAD',
      message: 'Command payload is invalid.',
      retryable: false,
    },
  });
}

/** Colyseus transport adapter; gameplay decisions remain in RoomApplicationService. */
export class TerrariumRoom extends Room<TerrariumRoomTypeOptions> {
  readonly #dependencies: TerrariumRoomDependencies;
  #application?: RoomApplicationService;
  #experimentId = '';
  #watchTimeout: { clear(): void } | undefined;
  #disposed = false;

  constructor(dependencies: TerrariumRoomDependencies) {
    super();
    this.#dependencies = dependencies;
  }

  onCreate(options: unknown): void {
    const parsed = roomConnectionOptionsSchema.safeParse(options);
    if (!parsed.success) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, 'Invalid room creation contract.');
    }
    this.#assertDeployment(parsed.data);
    if (parsed.data.seatId !== 'SEAT_A') {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, 'The creator must reserve SEAT_A.');
    }

    this.maxClients = 2;
    this.maxMessagesPerSecond = 30;
    this.#experimentId = parsed.data.experimentId ?? this.roomId;
    this.#application = new RoomApplicationService({
      bundle: this.#dependencies.bundle,
      seed: (this.#dependencies.createSeed ?? createSeed)(),
      mapAcceptedInterventions: this.#dependencies.mapAcceptedInterventions,
      onSecondSeatRoleLocked: () =>
        this.#dependencies.lifecycle.markSecondSeatOccupied(this.#experimentId),
      ...(this.#dependencies.resolve === undefined ? {} : { resolve: this.#dependencies.resolve }),
    });
    this.state = this.#application.projection;
    this.#registerCommandHandlers();
  }

  onAuth(client: TerrariumClient, options: unknown): boolean {
    const parsed = roomConnectionOptionsSchema.safeParse(options);
    if (!parsed.success) return false;
    try {
      this.#assertDeployment(parsed.data);
    } catch {
      return false;
    }
    if (parsed.data.experimentId !== undefined && parsed.data.experimentId !== this.#experimentId) {
      return false;
    }
    client.userData = { seatId: parsed.data.seatId };
    return true;
  }

  onJoin(client: TerrariumClient): void {
    const data = this.#clientData(client);
    const application = this.#getApplication();
    const result = application.joinSeat(data.seatId, client.sessionId);
    commitProjection(this.state, result.projection);
    client.view = createUnassignedStateView();
  }

  onDrop(client: TerrariumClient): void {
    const data = this.#clientData(client);
    const application = this.#getApplication();
    if (application.phase === 'COMPLETED') return;
    const projection = application.markDropped(data.seatId, client.sessionId);
    commitProjection(this.state, projection);
    this.#clearWatchTimeout();
    this.broadcast(SERVER_MESSAGE_TYPES.SESSION_NOTICE, {
      code: 'PEER_DROPPED',
      text: 'An observer disconnected. The experiment is paused for reconnection.',
    });
    this.allowReconnection(client, LIVE_RECONNECT_GRACE_SECONDS);
  }

  onReconnect(client: TerrariumClient): void {
    const data = this.#clientData(client);
    const application = this.#getApplication();
    const role = application.roleForSeat(data.seatId);
    if (
      client.view === undefined ||
      data.role !== role ||
      getStateViewRole(client.view, this.state) !== role
    ) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'Reconnection StateView ownership mismatch.');
    }
    const projection = application.markReconnected(data.seatId, client.sessionId);
    commitProjection(this.state, projection);
    this.broadcast(SERVER_MESSAGE_TYPES.SESSION_NOTICE, {
      code: 'PEER_RECONNECTED',
      text: 'The observer reconnected to the live experiment.',
    });
    if (application.phase === 'WATCHING') this.#scheduleWatchTimeout();
  }

  async onLeave(client: TerrariumClient): Promise<void> {
    const data = this.#clientData(client);
    const result = this.#getApplication().finalLeave(data.seatId, client.sessionId);
    if (result.releasedUnassignedSecondSeat) {
      const released = this.#dependencies.lifecycle.releaseUnoccupiedSecondSeat(this.#experimentId);
      commitProjection(this.state, result.projection);
      if (!released) {
        throw new ServerError(
          ErrorCode.APPLICATION_ERROR,
          'The unoccupied second-seat reservation is out of sync.',
        );
      }
      return;
    }
    commitProjection(this.state, result.projection);
    if (result.terminated) {
      this.#clearWatchTimeout();
      try {
        await this.lock();
      } finally {
        this.#dependencies.lifecycle.removeExperiment(this.#experimentId);
      }
      this.broadcast(SERVER_MESSAGE_TYPES.SESSION_NOTICE, {
        code: 'ROOM_PAUSED',
        text: 'The live experiment ended after an observer left.',
      });
    }
  }

  onDispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#clearWatchTimeout();
    if (this.#experimentId.length > 0) {
      this.#dependencies.lifecycle.removeExperiment(this.#experimentId);
    }
  }

  #registerCommandHandlers(): void {
    for (const messageType of Object.values(CLIENT_MESSAGE_TYPES)) {
      this.onMessage(messageType, (client: TerrariumClient, message: unknown) => {
        this.#handleCommand(client, messageType, message);
      });
    }
  }

  #handleCommand(client: TerrariumClient, type: string, message: unknown): void {
    const parsed = clientCommandSchema.safeParse({ type, command: message });
    if (!parsed.success) {
      client.send(
        SERVER_MESSAGE_TYPES.COMMAND_REJECTED,
        invalidPayloadRejection(message, this.#getApplication().projection.revision),
      );
      return;
    }

    const application = this.#getApplication();
    const previousPhase = application.phase;
    const data = this.#clientData(client);
    const result = application.execute(data.seatId, parsed.data as ClientCommand);
    if (result.projection !== undefined) {
      commitProjection(this.state, result.projection);
    }
    if (result.selectedRole !== undefined) {
      client.userData = { seatId: data.seatId, role: result.selectedRole };
      this.#restoreView(client);
    }

    client.send(
      result.accepted
        ? SERVER_MESSAGE_TYPES.COMMAND_ACCEPTED
        : SERVER_MESSAGE_TYPES.COMMAND_REJECTED,
      result.response,
    );
    this.#afterPhaseChange(previousPhase, application.phase);
  }

  #afterPhaseChange(previous: string, current: string): void {
    if (previous !== 'WATCHING' && current === 'WATCHING') {
      this.#scheduleWatchTimeout();
    } else if (previous === 'WATCHING' && current !== 'WATCHING') {
      this.#clearWatchTimeout();
    }
  }

  #scheduleWatchTimeout(): void {
    this.#clearWatchTimeout();
    const application = this.#getApplication();
    const playbackId = application.playbackId;
    if (playbackId.length === 0) return;
    this.#watchTimeout = this.clock.setTimeout(() => {
      this.#watchTimeout = undefined;
      const projection = application.completeWatchAfterTimeout(playbackId);
      if (projection !== undefined) commitProjection(this.state, projection);
    }, WATCH_PLAYBACK_TIMEOUT_MS);
  }

  #clearWatchTimeout(): void {
    this.#watchTimeout?.clear();
    this.#watchTimeout = undefined;
  }

  #restoreView(client: TerrariumClient): void {
    const data = this.#clientData(client);
    const role = this.#getApplication().roleForSeat(data.seatId);
    if (data.role !== undefined && data.role !== role) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'Reconnection role ownership mismatch.');
    }
    client.view = createUnassignedStateView();
    if (role !== undefined) {
      bindStateViewRole(client.view, this.state, role);
      client.userData = { seatId: data.seatId, role };
    }
  }

  #assertDeployment(options: TerrariumRoomConnectionOptions): void {
    const manifest = this.#dependencies.bundle.manifest;
    if (
      options.protocolVersion !== PROTOCOL_VERSION ||
      options.engineContractVersion !== manifest.engineContractVersion ||
      options.contentHash !== manifest.contentHash ||
      options.studyId !== manifest.studyId
    ) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'Reservation deployment contract mismatch.');
    }
  }

  #clientData(client: TerrariumClient): TerrariumClientData {
    if (client.userData === undefined) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'The client has no trusted seat binding.');
    }
    return client.userData;
  }

  #getApplication(): RoomApplicationService {
    if (this.#application === undefined) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, 'Room application is unavailable.');
    }
    return this.#application;
  }
}

export type TerrariumRoomClass = new () => TerrariumRoom;

export function createTerrariumRoomClass(
  dependencies: TerrariumRoomDependencies,
): TerrariumRoomClass {
  return class ConfiguredTerrariumRoom extends TerrariumRoom {
    constructor() {
      super(dependencies);
    }
  };
}

export function createTerrariumRoomDefinition(
  dependencies: TerrariumRoomDependencies,
): RegisteredHandler<TerrariumRoom> {
  return defineRoom(createTerrariumRoomClass(dependencies));
}

export function createTerrariumRoomDefinitions(dependencies: TerrariumRoomDependencies) {
  return {
    [TERRARIUM_ROOM_NAME]: createTerrariumRoomDefinition(dependencies),
  } as const;
}
