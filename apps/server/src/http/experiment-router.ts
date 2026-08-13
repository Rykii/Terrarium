import { randomUUID } from 'node:crypto';

import type { CompiledContentManifest } from '@terrarium/game-content';
import {
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  STUDY_ID,
  apiFailureSchema,
  contentHashSchema,
  createExperimentRequestSchema,
  createExperimentSuccessSchema,
  joinExperimentPathParamsSchema,
  joinExperimentRequestSchema,
  joinExperimentSuccessSchema,
  seatReservationV1Schema,
  type ApiFailure,
  type ProtocolErrorCode,
} from '@terrarium/game-protocol';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';

import {
  LiveExperimentRegistry,
  type PendingSecondSeatReservation,
} from '../live-registry/index.js';
import { BoundedRateLimiter, type RateLimitDecision } from './bounded-rate-limiter.js';
import type {
  ExperimentMatchmakerPort,
  ExperimentSeatReservationOptions,
} from './matchmaker-port.js';

type Clock = () => number;

type DeploymentManifest = Pick<
  CompiledContentManifest,
  'contentHash' | 'engineContractVersion' | 'studyId'
>;

export interface SafeExperimentApiLogEvent {
  readonly correlationId: string;
  readonly event: 'EXPERIMENT_API_INTERNAL_ERROR';
  readonly operation: string;
}

export interface ExperimentApiLogger {
  error(event: SafeExperimentApiLogEvent): void;
}

export interface RateLimitPolicy {
  readonly limit: number;
  readonly maxKeys: number;
  readonly windowMs: number;
}

export interface ExperimentApiRateLimits {
  readonly createPerIp?: Partial<RateLimitPolicy>;
  readonly joinPerIp?: Partial<RateLimitPolicy>;
  readonly joinPerInvite?: Partial<RateLimitPolicy>;
}

export interface CreateExperimentRouterOptions {
  readonly clock?: Clock;
  readonly contentManifest: DeploymentManifest;
  readonly inviteWebOrigin: string | URL;
  readonly isReady: () => boolean | Promise<boolean>;
  readonly logger?: ExperimentApiLogger;
  readonly matchmaker: ExperimentMatchmakerPort;
  readonly rateLimits?: ExperimentApiRateLimits;
  readonly registry: LiveExperimentRegistry;
  readonly roomName: string;
}

const DEFAULT_CREATE_RATE_LIMIT: RateLimitPolicy = Object.freeze({
  limit: 10,
  maxKeys: 10_000,
  windowMs: 60_000,
});
const DEFAULT_JOIN_IP_RATE_LIMIT: RateLimitPolicy = Object.freeze({
  limit: 30,
  maxKeys: 10_000,
  windowMs: 60_000,
});
const DEFAULT_JOIN_INVITE_RATE_LIMIT: RateLimitPolicy = Object.freeze({
  limit: 8,
  maxKeys: 10_000,
  windowMs: 60_000,
});

function rateLimitPolicy(
  defaults: RateLimitPolicy,
  override: Partial<RateLimitPolicy> | undefined,
): RateLimitPolicy {
  return {
    limit: override?.limit ?? defaults.limit,
    maxKeys: override?.maxKeys ?? defaults.maxKeys,
    windowMs: override?.windowMs ?? defaults.windowMs,
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isJsonBodyError(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  return (
    (value.type === 'entity.parse.failed' && value.status === 400) ||
    (value.type === 'entity.too.large' && value.status === 413)
  );
}

function hasDeploymentMismatch(value: unknown, manifest: DeploymentManifest): boolean {
  if (!isRecord(value)) {
    return false;
  }
  return (
    ('protocolVersion' in value && value.protocolVersion !== PROTOCOL_VERSION) ||
    ('engineContractVersion' in value &&
      value.engineContractVersion !== manifest.engineContractVersion) ||
    ('contentHash' in value && value.contentHash !== manifest.contentHash)
  );
}

function createFailure(
  code: ProtocolErrorCode,
  message: string,
  retryable: boolean,
  details?: Readonly<Record<string, string | number | boolean>>,
): ApiFailure {
  return apiFailureSchema.parse({
    ok: false,
    protocolVersion: PROTOCOL_VERSION,
    error: {
      code,
      message,
      retryable,
      ...(details === undefined ? {} : { details }),
    },
  });
}

function sendFailure(
  response: Response,
  status: number,
  code: ProtocolErrorCode,
  message: string,
  retryable: boolean,
  details?: Readonly<Record<string, string | number | boolean>>,
): void {
  response.status(status).json(createFailure(code, message, retryable, details));
}

function sendInvalidPayload(response: Response): void {
  sendFailure(response, 400, 'INVALID_PAYLOAD', 'Request payload is invalid.', false);
}

function sendDeploymentMismatch(response: Response): void {
  sendFailure(
    response,
    409,
    'PROTOCOL_MISMATCH',
    'Client and server deployment contracts do not match.',
    false,
  );
}

function requestIp(request: Request): string {
  return request.ip || request.socket.remoteAddress || 'unknown';
}

function retryAfterSeconds(decision: Extract<RateLimitDecision, { allowed: false }>): number {
  return Math.max(1, Math.ceil(decision.retryAfterMs / 1_000));
}

function sendRateLimit(
  response: Response,
  decision: Extract<RateLimitDecision, { allowed: false }>,
) {
  const retryAfter = retryAfterSeconds(decision);
  response.setHeader('Retry-After', String(retryAfter));
  sendFailure(response, 429, 'RATE_LIMITED', 'Too many requests. Try again later.', true, {
    retryAfterSeconds: retryAfter,
  });
}

function sendNotReady(response: Response): void {
  sendFailure(
    response,
    503,
    'INTERNAL_ERROR',
    'The service is not ready to accept reservations.',
    true,
  );
}

function createSeatOptions(
  manifest: DeploymentManifest,
  seatId: 'SEAT_A' | 'SEAT_B',
  experimentId?: string,
): ExperimentSeatReservationOptions {
  return Object.freeze({
    contentHash: manifest.contentHash,
    engineContractVersion: manifest.engineContractVersion,
    ...(experimentId === undefined ? {} : { experimentId }),
    protocolVersion: PROTOCOL_VERSION,
    seatId,
    studyId: STUDY_ID,
  });
}

function operationName(response: Response): string {
  switch (response.locals.operation) {
    case 'create_experiment':
    case 'join_experiment':
    case 'readiness':
      return response.locals.operation;
    default:
      return 'unknown';
  }
}

export function createExperimentRouter(options: CreateExperimentRouterOptions): express.Router {
  const clock = options.clock ?? Date.now;
  const contentHash = contentHashSchema.parse(options.contentManifest.contentHash);
  const manifest: DeploymentManifest = Object.freeze({
    contentHash,
    engineContractVersion: options.contentManifest.engineContractVersion,
    studyId: options.contentManifest.studyId,
  });
  if (manifest.engineContractVersion !== ENGINE_CONTRACT_VERSION || manifest.studyId !== STUDY_ID) {
    throw new Error('The compiled content manifest does not match the protocol deployment.');
  }
  if (options.roomName.length === 0) {
    throw new Error('roomName must not be empty.');
  }

  const inviteWebOrigin = new URL(options.inviteWebOrigin);
  if (inviteWebOrigin.protocol !== 'http:' && inviteWebOrigin.protocol !== 'https:') {
    throw new Error('inviteWebOrigin must use HTTP or HTTPS.');
  }

  const createLimiter = new BoundedRateLimiter({
    ...rateLimitPolicy(DEFAULT_CREATE_RATE_LIMIT, options.rateLimits?.createPerIp),
    clock,
  });
  const joinIpLimiter = new BoundedRateLimiter({
    ...rateLimitPolicy(DEFAULT_JOIN_IP_RATE_LIMIT, options.rateLimits?.joinPerIp),
    clock,
  });
  const joinInviteLimiter = new BoundedRateLimiter({
    ...rateLimitPolicy(DEFAULT_JOIN_INVITE_RATE_LIMIT, options.rateLimits?.joinPerInvite),
    clock,
  });

  const router = express.Router();
  router.use(express.json({ limit: '16kb', strict: true, type: 'application/json' }));

  router.get('/healthz', (_request, response) => {
    response.status(204).end();
  });

  router.get('/readyz', async (_request, response) => {
    response.locals.operation = 'readiness';
    if (await options.isReady()) {
      response.status(204).end();
      return;
    }
    sendNotReady(response);
  });

  router.post('/api/v1/experiments', async (request, response) => {
    response.locals.operation = 'create_experiment';
    const rateLimit = createLimiter.consume(requestIp(request));
    if (!rateLimit.allowed) {
      sendRateLimit(response, rateLimit);
      return;
    }
    if (!(await options.isReady())) {
      sendNotReady(response);
      return;
    }

    if (hasDeploymentMismatch(request.body, manifest)) {
      sendDeploymentMismatch(response);
      return;
    }
    const parsedRequest = createExperimentRequestSchema.safeParse(request.body);
    if (!parsedRequest.success) {
      sendInvalidPayload(response);
      return;
    }

    const rawReservation = await options.matchmaker.create(
      options.roomName,
      createSeatOptions(manifest, 'SEAT_A'),
    );
    const seatReservation = seatReservationV1Schema.parse(rawReservation);
    const experiment = options.registry.registerExperiment(
      seatReservation.roomId,
      seatReservation.roomId,
    );
    const reservationExpiresAt = new Date(experiment.creatorReservationExpiresAt).toISOString();
    const inviteUrl = new URL(`/join/${experiment.inviteCode}`, inviteWebOrigin).toString();
    const success = createExperimentSuccessSchema.parse({
      ok: true,
      protocolVersion: PROTOCOL_VERSION,
      data: {
        experimentId: experiment.experimentId,
        inviteCode: experiment.inviteCode,
        inviteUrl,
        reservationExpiresAt,
        seatId: 'SEAT_A',
        seatReservation,
      },
    });
    response.status(201).json(success);
  });

  router.post('/api/v1/invitations/:inviteCode/reservations', async (request, response) => {
    response.locals.operation = 'join_experiment';
    const parsedPath = joinExperimentPathParamsSchema.safeParse(request.params);
    if (!parsedPath.success) {
      sendFailure(response, 401, 'CAPABILITY_INVALID', 'Invitation capability is invalid.', false);
      return;
    }

    const ipRateLimit = joinIpLimiter.consume(requestIp(request));
    if (!ipRateLimit.allowed) {
      sendRateLimit(response, ipRateLimit);
      return;
    }
    const inviteRateLimit = joinInviteLimiter.consume(parsedPath.data.inviteCode);
    if (!inviteRateLimit.allowed) {
      sendRateLimit(response, inviteRateLimit);
      return;
    }
    if (!(await options.isReady())) {
      sendNotReady(response);
      return;
    }

    if (hasDeploymentMismatch(request.body, manifest)) {
      sendDeploymentMismatch(response);
      return;
    }
    const parsedRequest = joinExperimentRequestSchema.safeParse(request.body);
    if (!parsedRequest.success) {
      sendInvalidPayload(response);
      return;
    }

    const beginResult = options.registry.beginSecondSeatReservation(parsedPath.data.inviteCode);
    if (beginResult.status === 'CAPABILITY_INVALID') {
      sendFailure(response, 401, 'CAPABILITY_INVALID', 'Invitation capability is invalid.', false);
      return;
    }
    if (beginResult.status === 'RESERVATION_EXPIRED') {
      sendFailure(
        response,
        403,
        'RESERVATION_EXPIRED',
        'Invitation capability has expired.',
        false,
      );
      return;
    }
    if (beginResult.status === 'ROOM_FULL') {
      sendFailure(response, 409, 'ROOM_FULL', 'The second seat is already reserved.', false);
      return;
    }

    const pendingReservation: PendingSecondSeatReservation = beginResult.reservation;
    try {
      const rawReservation = await options.matchmaker.reserveSeatFor(
        pendingReservation.roomId,
        createSeatOptions(manifest, pendingReservation.seatId, pendingReservation.experimentId),
      );
      const seatReservation = seatReservationV1Schema.parse(rawReservation);
      if (seatReservation.roomId !== pendingReservation.roomId) {
        throw new Error('The matchmaker returned a reservation for a different room.');
      }
      const committed = pendingReservation.commit();
      if (committed === undefined) {
        throw new Error('The second-seat reservation could not be committed.');
      }

      const success = joinExperimentSuccessSchema.parse({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        data: {
          experimentId: committed.experimentId,
          reservationExpiresAt: new Date(committed.reservationExpiresAt).toISOString(),
          seatId: committed.seatId,
          seatReservation,
        },
      });
      response.status(201).json(success);
    } catch (error) {
      pendingReservation.release();
      throw error;
    }
  });

  router.use((_request, response) => {
    sendFailure(response, 404, 'ROOM_NOT_FOUND', 'The requested API route was not found.', false);
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
    void _next;
    if (response.headersSent) {
      response.end();
      return;
    }
    if (isJsonBodyError(error)) {
      sendInvalidPayload(response);
      return;
    }

    const correlationId = randomUUID();
    try {
      options.logger?.error(
        Object.freeze({
          correlationId,
          event: 'EXPERIMENT_API_INTERNAL_ERROR',
          operation: operationName(response),
        }),
      );
    } catch {
      // A diagnostic sink must not change or expose the safe HTTP failure.
    }
    sendFailure(response, 500, 'INTERNAL_ERROR', 'The request could not be completed.', false, {
      correlationId,
    });
  };
  router.use(errorHandler);

  return router;
}
