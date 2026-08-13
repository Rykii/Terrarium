import { isIP, type AddressInfo } from 'node:net';

import { CloseCode, matchMaker, defineServer, type Server } from '@colyseus/core';
import { Encoder } from '@colyseus/schema';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  study01ContentBundle,
  study01ContentHash,
  study01RuntimeStudy,
  type RuntimeStudyDefinition,
} from '@terrarium/game-content';
import { seatReservationV1Schema, type SeatReservationV1 } from '@terrarium/game-protocol';
import {
  assertSimulationSeed,
  canonicalSerialize,
  hashSimulationState,
  resolveDay,
  type AcceptedIntervention,
  type CellId,
  type InterventionId,
  type OrganismGroupId,
  type SimulationInterventionDefinition,
  type SimulationSeed,
} from '@terrarium/simulation-core';

import {
  createExperimentRouter,
  type ExperimentApiLogger,
  type ExperimentMatchmakerPort,
  type ExperimentSeatReservationOptions,
} from './http/index.js';
import { LiveExperimentRegistry } from './live-registry/index.js';
import {
  createTerrariumRoomDefinitions,
  TERRARIUM_ROOM_NAME,
  type TerrariumRoomDependencies,
} from './rooms/index.js';
import type { AcceptedInterventionMappingInput } from './application/index.js';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 2567;
const DEFAULT_INVITE_WEB_ORIGIN = 'http://localhost:5173';
const TERRARIUM_SCHEMA_BUFFER_SIZE = 24 * 1024;
const DOMAIN_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*){2,}$/;
const HOSTNAME_PATTERN =
  /^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

type RuntimeInterventionDefinition = RuntimeStudyDefinition['interventions'][number];

export interface TerrariumServerEnvironment {
  readonly host: string;
  readonly inviteWebOrigin: URL;
  readonly port: number;
}

export interface TerrariumServerTestingDependencies {
  /** Test-only deterministic room seed. Production always uses the room's CSPRNG default. */
  readonly fixedSeed?: SimulationSeed;
  /** Test-only observation point over successful deterministic resolver results. */
  readonly onResolvedStateHash?: (stateHash: string) => void;
}

export interface CreateTerrariumServerOptions {
  readonly host?: string;
  readonly inviteWebOrigin: string | URL;
  readonly logger?: ExperimentApiLogger;
  readonly port?: number;
  readonly testing?: TerrariumServerTestingDependencies;
}

export interface TerrariumServerEndpoints {
  readonly apiBaseUrl: string;
  readonly contentHash: string;
  readonly endpoint: string;
  readonly host: string;
  readonly port: number;
}

export interface TerrariumServerApplication {
  readonly contentHash: string;
  readonly gameServer: Server;
  readonly registry: LiveExperimentRegistry;
  isReady(): boolean;
  start(): Promise<TerrariumServerEndpoints>;
  stop(): Promise<void>;
}

/** Safe, stable failure used when trusted composition inputs disagree internally. */
export class InterventionMappingError extends Error {
  constructor() {
    super('Accepted intervention does not match the compiled Study 01 contract.');
    this.name = 'InterventionMappingError';
  }
}

function mappingFailure(): never {
  throw new InterventionMappingError();
}

function isDomainIdWithPrefix(value: string, prefix: string): boolean {
  return value.length <= 96 && DOMAIN_ID_PATTERN.test(value) && value.startsWith(`${prefix}.`);
}

function interventionId(value: string): InterventionId {
  return isDomainIdWithPrefix(value, 'intervention') ? (value as InterventionId) : mappingFailure();
}

function cellId(value: string): CellId {
  return isDomainIdWithPrefix(value, 'cell') ? (value as CellId) : mappingFailure();
}

function groupId(value: string): OrganismGroupId {
  return isDomainIdWithPrefix(value, 'group') ? (value as OrganismGroupId) : mappingFailure();
}

function targetForCore(target: RuntimeInterventionDefinition['target']) {
  return target === 'HEX' ? ('CELL' as const) : target;
}

function compiledDefinitionFor(
  definition: RuntimeInterventionDefinition,
): SimulationInterventionDefinition {
  const compiled = study01RuntimeStudy.simulationContent.interventions.find(
    (candidate) => candidate.interventionTypeId === definition.id,
  );
  if (
    compiled === undefined ||
    compiled.interventionTypeId !== definition.id ||
    compiled.target !== targetForCore(definition.target) ||
    canonicalSerialize(compiled.effects) !== canonicalSerialize(definition.modelEffects) ||
    compiled.parameters.length !== definition.parameters.length ||
    compiled.parameters.some((parameter, index) => {
      const runtimeParameter = definition.parameters[index];
      return (
        runtimeParameter === undefined ||
        parameter.parameterId !== runtimeParameter.id ||
        parameter.minimum !== runtimeParameter.minimum.value ||
        parameter.maximum !== runtimeParameter.maximum.value ||
        parameter.step !== runtimeParameter.step.value
      );
    })
  ) {
    return mappingFailure();
  }
  return compiled;
}

function requireDefinition(
  input: AcceptedInterventionMappingInput,
  target: RuntimeInterventionDefinition['target'],
  expectedEffectKind:
    'CHANGE_ENVIRONMENT' | 'PLACE_EXCLOSURE' | 'PLACE_REFUGE' | 'RELOCATE_GROUP' | undefined,
): void {
  if (input.definition.id !== input.proposal.typeId || input.definition.target !== target) {
    mappingFailure();
  }

  const compiled = compiledDefinitionFor(input.definition);
  if (compiled.parameters.length !== 0) {
    // Protocol v1 has no numeric intervention parameters. A future definition
    // must extend the shared discriminated payload before it can be accepted.
    mappingFailure();
  }
  if (
    expectedEffectKind === undefined
      ? compiled.effects.length !== 0
      : compiled.effects.length !== 1 || compiled.effects[0]?.kind !== expectedEffectKind
  ) {
    mappingFailure();
  }
}

function hasNoParameters(value: object): boolean {
  return Object.keys(value).length === 0;
}

function mapAcceptedIntervention(input: AcceptedInterventionMappingInput): AcceptedIntervention {
  const proposalInterventionId = interventionId(input.proposal.interventionId);
  const base = {
    seatId: input.seatId,
    interventionId: proposalInterventionId,
    parameters: [],
  } as const;

  switch (input.proposal.typeId) {
    case 'intervention.environment.irrigate-patch':
    case 'intervention.environment.drain-patch':
    case 'intervention.environment.shade-patch': {
      requireDefinition(input, 'HEX', 'CHANGE_ENVIRONMENT');
      if (!hasNoParameters(input.proposal.parameters)) mappingFailure();
      return {
        ...base,
        interventionTypeId: input.proposal.typeId,
        targetCellId: cellId(input.proposal.targetId),
      };
    }
    case 'intervention.environment.no-intervention':
    case 'intervention.biological.no-intervention': {
      requireDefinition(input, 'WORLD', undefined);
      if (input.proposal.targetId !== 'world' || !hasNoParameters(input.proposal.parameters)) {
        mappingFailure();
      }
      return { ...base, interventionTypeId: input.proposal.typeId };
    }
    case 'intervention.biological.relocate-cluster': {
      requireDefinition(input, 'ORGANISM_GROUP', 'RELOCATE_GROUP');
      if (Object.keys(input.proposal.parameters).join(',') !== 'destinationCellId') {
        mappingFailure();
      }
      return {
        ...base,
        interventionTypeId: input.proposal.typeId,
        targetGroupId: groupId(input.proposal.targetId),
        destinationCellId: cellId(input.proposal.parameters.destinationCellId),
      };
    }
    case 'intervention.biological.place-refuge': {
      requireDefinition(input, 'HEX', 'PLACE_REFUGE');
      if (!hasNoParameters(input.proposal.parameters)) mappingFailure();
      return {
        ...base,
        interventionTypeId: input.proposal.typeId,
        targetCellId: cellId(input.proposal.targetId),
      };
    }
    case 'intervention.biological.temporary-exclosure': {
      requireDefinition(input, 'HEX', 'PLACE_EXCLOSURE');
      if (!hasNoParameters(input.proposal.parameters)) mappingFailure();
      return {
        ...base,
        interventionTypeId: input.proposal.typeId,
        targetCellId: cellId(input.proposal.targetId),
      };
    }
  }
}

/** Maps only exact protocol/content pairs into the core sealed intervention union. */
export function mapStudy01AcceptedInterventions(
  interventions: readonly AcceptedInterventionMappingInput[],
): readonly AcceptedIntervention[] {
  return interventions.map(mapAcceptedIntervention);
}

function reservation(value: unknown): SeatReservationV1 {
  return seatReservationV1Schema.parse(value);
}

/** Locked @colyseus/core matchmaking adapter used by both HTTP reservation paths. */
export function createColyseusExperimentMatchmaker(): ExperimentMatchmakerPort {
  return Object.freeze({
    async create(
      roomName: string,
      options: ExperimentSeatReservationOptions,
    ): Promise<SeatReservationV1> {
      return reservation(await matchMaker.create(roomName, options));
    },
    async reserveSeatFor(
      roomId: string,
      options: ExperimentSeatReservationOptions,
    ): Promise<SeatReservationV1> {
      const room = await matchMaker.getRoomById(roomId);
      return reservation(await matchMaker.reserveSeatFor(room, options));
    },
  });
}

function parseHost(value: string): string {
  const ipVersion = isIP(value);
  if (ipVersion === 0 && (/^[0-9.]+$/.test(value) || !HOSTNAME_PATTERN.test(value))) {
    throw new TypeError('HOST must be a hostname or IP address without a URL scheme.');
  }
  return value;
}

function parseEnvironmentPort(value: string): number {
  if (!/^[1-9][0-9]{0,4}$/.test(value)) {
    throw new TypeError('PORT must be a decimal integer from 1 through 65535.');
  }
  const port = Number(value);
  if (port > 65_535) {
    throw new TypeError('PORT must be a decimal integer from 1 through 65535.');
  }
  return port;
}

function parseFactoryPort(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 65_535) {
    throw new TypeError('port must be an integer from 0 through 65535.');
  }
  return value;
}

function parseInviteWebOrigin(value: string | URL): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError(
      'INVITE_WEB_ORIGIN must be an HTTP(S) origin without credentials or a path.',
    );
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.pathname !== '/' ||
    url.search.length > 0 ||
    url.hash.length > 0
  ) {
    throw new TypeError(
      'INVITE_WEB_ORIGIN must be an HTTP(S) origin without credentials or a path.',
    );
  }
  return url;
}

export function readTerrariumServerEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): TerrariumServerEnvironment {
  return Object.freeze({
    host: parseHost(environment.HOST ?? DEFAULT_HOST),
    inviteWebOrigin: parseInviteWebOrigin(
      environment.INVITE_WEB_ORIGIN ?? DEFAULT_INVITE_WEB_ORIGIN,
    ),
    port: parseEnvironmentPort(environment.PORT ?? String(DEFAULT_PORT)),
  });
}

function urlHost(host: string): string {
  return host.includes(':') ? `[${host}]` : host;
}

function listeningEndpoints(gameServer: Server, host: string): TerrariumServerEndpoints {
  const address = gameServer.transport.server?.address();
  if (address === null || address === undefined || typeof address === 'string') {
    throw new Error('Terrarium server did not bind to a TCP port.');
  }
  const port = (address as AddressInfo).port;
  const authority = `${urlHost(host)}:${port}`;
  return Object.freeze({
    apiBaseUrl: `http://${authority}`,
    contentHash: study01ContentHash,
    endpoint: `ws://${authority}`,
    host,
    port,
  });
}

/** Creates the single-process HTTP + Colyseus composition without listening. */
export function createTerrariumServer(
  options: CreateTerrariumServerOptions,
): TerrariumServerApplication {
  const host = parseHost(options.host ?? DEFAULT_HOST);
  const port = parseFactoryPort(options.port ?? DEFAULT_PORT);
  const inviteWebOrigin = parseInviteWebOrigin(options.inviteWebOrigin);
  const fixedSeed = options.testing?.fixedSeed;
  if (fixedSeed !== undefined) assertSimulationSeed(fixedSeed, 'testing.fixedSeed');

  // SchemaSerializer snapshots its full-state buffer when a room is created.
  // Study 01's filtered full state exceeds the upstream 8 KiB default, and a
  // stale pre-growth buffer would truncate the shared prefix of StateViews.
  Encoder.BUFFER_SIZE = Math.max(Encoder.BUFFER_SIZE, TERRARIUM_SCHEMA_BUFFER_SIZE);

  const registry = new LiveExperimentRegistry();
  let acceptingReservations = false;
  const canAcceptReservations = (): boolean =>
    acceptingReservations && matchMaker.state === matchMaker.MatchMakerState.READY;
  const roomDependencies: TerrariumRoomDependencies = {
    bundle: study01ContentBundle,
    lifecycle: registry,
    mapAcceptedInterventions: mapStudy01AcceptedInterventions,
    ...(fixedSeed === undefined ? {} : { createSeed: () => fixedSeed }),
    ...(options.testing?.onResolvedStateHash === undefined
      ? {}
      : {
          resolve: (state, interventions) => {
            const result = resolveDay(state, interventions);
            options.testing?.onResolvedStateHash?.(hashSimulationState(result.state));
            return result;
          },
        }),
  };
  const rooms = createTerrariumRoomDefinitions(roomDependencies);
  const matchmaker = createColyseusExperimentMatchmaker();
  const router = createExperimentRouter({
    contentManifest: study01ContentBundle.manifest,
    inviteWebOrigin,
    isReady: canAcceptReservations,
    ...(options.logger === undefined ? {} : { logger: options.logger }),
    matchmaker,
    registry,
    roomName: TERRARIUM_ROOM_NAME,
  });
  const gameServer = defineServer({
    rooms,
    transport: new WebSocketTransport(),
    gracefullyShutdown: false,
    greet: false,
    express: (app) => {
      app.use(router);
    },
  });

  let lifecycle: 'CREATED' | 'STARTING' | 'RUNNING' | 'STOPPING' | 'STOPPED' = 'CREATED';
  let endpoints: TerrariumServerEndpoints | undefined;

  return Object.freeze({
    contentHash: study01ContentHash,
    gameServer,
    registry,
    isReady: canAcceptReservations,
    async start(): Promise<TerrariumServerEndpoints> {
      if (lifecycle === 'RUNNING' && endpoints !== undefined) return endpoints;
      if (lifecycle !== 'CREATED') {
        throw new Error(`Terrarium server cannot start while ${lifecycle.toLowerCase()}.`);
      }
      lifecycle = 'STARTING';
      try {
        await gameServer.listen(port, host);
        endpoints = listeningEndpoints(gameServer, host);
        acceptingReservations = true;
        lifecycle = 'RUNNING';
        return endpoints;
      } catch (error) {
        acceptingReservations = false;
        lifecycle = 'STOPPED';
        throw error;
      }
    },
    async stop(): Promise<void> {
      if (lifecycle === 'STOPPED') return;
      if (lifecycle === 'STOPPING') return;
      if (lifecycle === 'CREATED') {
        lifecycle = 'STOPPED';
        return;
      }
      if (lifecycle === 'STARTING') {
        throw new Error('Terrarium server cannot stop while starting.');
      }
      acceptingReservations = false;
      lifecycle = 'STOPPING';
      try {
        // Terrarium treats non-consensual transport closure as a resumable drop.
        // End active sessions explicitly before Colyseus enters DISPOSING, where
        // opening a new reconnection window is intentionally rejected.
        await Promise.all(matchMaker.disconnectAll(CloseCode.CONSENTED));
        await gameServer.gracefullyShutdown(false);
      } finally {
        lifecycle = 'STOPPED';
      }
    },
  });
}

export function createTerrariumServerFromEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): TerrariumServerApplication {
  const configuration = readTerrariumServerEnvironment(environment);
  return createTerrariumServer(configuration);
}
