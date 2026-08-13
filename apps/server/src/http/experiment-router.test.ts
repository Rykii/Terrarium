import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  PROTOCOL_VERSION,
  STUDY_ID,
  apiFailureSchema,
  createExperimentSuccessSchema,
  joinExperimentSuccessSchema,
  type SeatReservationV1,
} from '@terrarium/game-protocol';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';

import { LiveExperimentRegistry } from '../live-registry/index.js';
import {
  createExperimentRouter,
  type ExperimentApiLogger,
  type ExperimentApiRateLimits,
  type SafeExperimentApiLogEvent,
} from './experiment-router.js';
import type {
  ExperimentMatchmakerPort,
  ExperimentSeatReservationOptions,
} from './matchmaker-port.js';

const CONTENT_HASH = 'sha256-http-contract-fixture';
const CREATE_REQUEST = Object.freeze({
  contentHash: CONTENT_HASH,
  engineContractVersion: 1,
  protocolVersion: PROTOCOL_VERSION,
  studyId: STUDY_ID,
});
const JOIN_REQUEST = Object.freeze({
  contentHash: CONTENT_HASH,
  engineContractVersion: 1,
  protocolVersion: PROTOCOL_VERSION,
});

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolvePromise: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });
  return {
    promise,
    resolve: (value: T) => resolvePromise?.(value),
  };
}

function seatReservation(roomId: string, sessionId: string): SeatReservationV1 {
  return Object.freeze({ name: 'terrarium', roomId, sessionId });
}

class StubMatchmaker implements ExperimentMatchmakerPort {
  readonly createCalls: Array<{
    readonly options: ExperimentSeatReservationOptions;
    readonly roomName: string;
  }> = [];
  readonly reserveCalls: Array<{
    readonly options: ExperimentSeatReservationOptions;
    readonly roomId: string;
  }> = [];
  createImplementation: (
    roomName: string,
    options: ExperimentSeatReservationOptions,
  ) => Promise<SeatReservationV1> = async () =>
    seatReservation(`room-${this.createCalls.length}`, `creator-${this.createCalls.length}`);
  reserveImplementation: (
    roomId: string,
    options: ExperimentSeatReservationOptions,
  ) => Promise<SeatReservationV1> = async (roomId) =>
    seatReservation(roomId, `joiner-${this.reserveCalls.length}`);

  async create(
    roomName: string,
    options: ExperimentSeatReservationOptions,
  ): Promise<SeatReservationV1> {
    this.createCalls.push({ options, roomName });
    return this.createImplementation(roomName, options);
  }

  async reserveSeatFor(
    roomId: string,
    options: ExperimentSeatReservationOptions,
  ): Promise<SeatReservationV1> {
    this.reserveCalls.push({ options, roomId });
    return this.reserveImplementation(roomId, options);
  }
}

interface StartApiOptions {
  readonly clock?: () => number;
  readonly isReady?: () => boolean | Promise<boolean>;
  readonly logger?: ExperimentApiLogger;
  readonly matchmaker?: StubMatchmaker;
  readonly rateLimits?: ExperimentApiRateLimits;
  readonly registry?: LiveExperimentRegistry;
}

interface RunningApi {
  readonly matchmaker: StubMatchmaker;
  readonly origin: string;
  readonly server: Server;
}

const runningServers = new Set<Server>();

async function startApi(options: StartApiOptions = {}): Promise<RunningApi> {
  const clock = options.clock ?? Date.now;
  const matchmaker = options.matchmaker ?? new StubMatchmaker();
  const registry =
    options.registry ??
    new LiveExperimentRegistry({
      clock,
      inviteTtlMs: 60_000,
      reservationTtlMs: 15_000,
    });
  const app = express();
  app.use(
    createExperimentRouter({
      clock,
      contentManifest: {
        contentHash: CONTENT_HASH,
        engineContractVersion: 1,
        studyId: STUDY_ID,
      },
      inviteWebOrigin: 'https://terrarium.test',
      isReady: options.isReady ?? (() => true),
      ...(options.logger === undefined ? {} : { logger: options.logger }),
      matchmaker,
      ...(options.rateLimits === undefined ? {} : { rateLimits: options.rateLimits }),
      registry,
      roomName: 'terrarium',
    }),
  );

  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  runningServers.add(server);
  const address = server.address() as AddressInfo;
  return { matchmaker, origin: `http://127.0.0.1:${address.port}`, server };
}

async function stopServer(server: Server): Promise<void> {
  if (!runningServers.delete(server)) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error === undefined ? resolve() : reject(error)));
  });
}

afterEach(async () => {
  await Promise.all([...runningServers].map(stopServer));
});

async function postJson(origin: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${origin}${path}`, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
}

async function responseJson(response: Response): Promise<unknown> {
  return JSON.parse(await response.text()) as unknown;
}

async function createExperiment(origin: string) {
  const response = await postJson(origin, '/api/v1/experiments', CREATE_REQUEST);
  const body = createExperimentSuccessSchema.parse(await responseJson(response));
  return { body, response };
}

describe('createExperimentRouter', () => {
  it('serves strict create/join contracts with server-issued seats and frozen matchmaker options', async () => {
    const api = await startApi();

    const created = await createExperiment(api.origin);
    expect(created.response.status).toBe(201);
    expect(created.body.data).toMatchObject({
      experimentId: 'room-1',
      seatId: 'SEAT_A',
      seatReservation: { roomId: 'room-1', sessionId: 'creator-1' },
    });
    expect(created.body.data.inviteCode).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    expect(created.body.data.inviteUrl).toBe(
      `https://terrarium.test/join/${created.body.data.inviteCode}`,
    );
    expect(api.matchmaker.createCalls).toHaveLength(1);
    expect(api.matchmaker.createCalls[0]?.options).toEqual({
      contentHash: CONTENT_HASH,
      engineContractVersion: 1,
      protocolVersion: 1,
      seatId: 'SEAT_A',
      studyId: STUDY_ID,
    });
    expect(Object.isFrozen(api.matchmaker.createCalls[0]?.options)).toBe(true);

    const joinedResponse = await postJson(
      api.origin,
      `/api/v1/invitations/${created.body.data.inviteCode}/reservations`,
      JOIN_REQUEST,
    );
    expect(joinedResponse.status).toBe(201);
    const joined = joinExperimentSuccessSchema.parse(await responseJson(joinedResponse));
    expect(joined.data).toMatchObject({
      experimentId: 'room-1',
      seatId: 'SEAT_B',
      seatReservation: { roomId: 'room-1', sessionId: 'joiner-1' },
    });
    expect(api.matchmaker.reserveCalls[0]?.options).toEqual({
      contentHash: CONTENT_HASH,
      engineContractVersion: 1,
      experimentId: 'room-1',
      protocolVersion: 1,
      seatId: 'SEAT_B',
      studyId: STUDY_ID,
    });
    expect(Object.isFrozen(api.matchmaker.reserveCalls[0]?.options)).toBe(true);
  });

  it('rejects unknown request fields with a strict ApiFailure', async () => {
    const api = await startApi();
    const response = await postJson(api.origin, '/api/v1/experiments', {
      ...CREATE_REQUEST,
      unexpected: true,
    });

    expect(response.status).toBe(400);
    const failure = apiFailureSchema.parse(await responseJson(response));
    expect(failure.error.code).toBe('INVALID_PAYLOAD');
    expect(api.matchmaker.createCalls).toHaveLength(0);
  });

  it.each([
    ['protocolVersion', 2],
    ['engineContractVersion', 2],
    ['contentHash', 'sha256-other-content'],
  ] as const)('rejects an exact %s mismatch before matchmaking', async (field, value) => {
    const api = await startApi();
    const response = await postJson(api.origin, '/api/v1/experiments', {
      ...CREATE_REQUEST,
      [field]: value,
    });

    expect(response.status).toBe(409);
    const failure = apiFailureSchema.parse(await responseJson(response));
    expect(failure.error.code).toBe('PROTOCOL_MISMATCH');
    expect(api.matchmaker.createCalls).toHaveLength(0);
  });

  it.each([
    ['protocolVersion', 2],
    ['engineContractVersion', 2],
    ['contentHash', 'sha256-other-content'],
  ] as const)('rejects an exact join %s mismatch before seat reservation', async (field, value) => {
    const api = await startApi();
    const created = await createExperiment(api.origin);
    const response = await postJson(
      api.origin,
      `/api/v1/invitations/${created.body.data.inviteCode}/reservations`,
      { ...JOIN_REQUEST, [field]: value },
    );

    expect(response.status).toBe(409);
    const failure = apiFailureSchema.parse(await responseJson(response));
    expect(failure.error.code).toBe('PROTOCOL_MISMATCH');
    expect(api.matchmaker.reserveCalls).toHaveLength(0);
  });

  it('exposes liveness and gates readiness and new reservations', async () => {
    let ready = true;
    const api = await startApi({ isReady: () => ready });

    expect((await fetch(`${api.origin}/healthz`)).status).toBe(204);
    expect((await fetch(`${api.origin}/readyz`)).status).toBe(204);

    ready = false;
    const readiness = await fetch(`${api.origin}/readyz`);
    expect(readiness.status).toBe(503);
    expect(apiFailureSchema.parse(await responseJson(readiness)).error.code).toBe('INTERNAL_ERROR');

    const createResponse = await postJson(api.origin, '/api/v1/experiments', CREATE_REQUEST);
    expect(createResponse.status).toBe(503);
    expect(apiFailureSchema.parse(await responseJson(createResponse)).error.retryable).toBe(true);
    expect(api.matchmaker.createCalls).toHaveLength(0);
  });

  it('enforces bounded per-IP and per-invite rate limits', async () => {
    const api = await startApi({
      rateLimits: {
        joinPerInvite: { limit: 1, maxKeys: 8, windowMs: 60_000 },
        joinPerIp: { limit: 2, maxKeys: 8, windowMs: 60_000 },
      },
    });
    const first = await createExperiment(api.origin);
    const second = await createExperiment(api.origin);

    const firstJoin = await postJson(
      api.origin,
      `/api/v1/invitations/${first.body.data.inviteCode}/reservations`,
      JOIN_REQUEST,
    );
    expect(firstJoin.status).toBe(201);

    const inviteLimited = await postJson(
      api.origin,
      `/api/v1/invitations/${first.body.data.inviteCode}/reservations`,
      JOIN_REQUEST,
    );
    expect(inviteLimited.status).toBe(429);
    const inviteFailure = apiFailureSchema.parse(await responseJson(inviteLimited));
    expect(inviteFailure.error.code).toBe('RATE_LIMITED');
    expect(JSON.stringify(inviteFailure)).not.toContain(first.body.data.inviteCode);
    expect(inviteLimited.headers.get('retry-after')).toBe('60');

    const ipLimited = await postJson(
      api.origin,
      `/api/v1/invitations/${second.body.data.inviteCode}/reservations`,
      JOIN_REQUEST,
    );
    expect(ipLimited.status).toBe(429);
    expect(apiFailureSchema.parse(await responseJson(ipLimited)).error.code).toBe('RATE_LIMITED');
    expect(api.matchmaker.reserveCalls).toHaveLength(1);
  });

  it('atomically rejects a concurrent reservation for the second seat', async () => {
    const entered = deferred<void>();
    const release = deferred<void>();
    const matchmaker = new StubMatchmaker();
    matchmaker.reserveImplementation = async (roomId) => {
      entered.resolve();
      await release.promise;
      return seatReservation(roomId, 'joiner-concurrent');
    };
    const api = await startApi({ matchmaker });
    const created = await createExperiment(api.origin);
    const path = `/api/v1/invitations/${created.body.data.inviteCode}/reservations`;

    const firstRequest = postJson(api.origin, path, JOIN_REQUEST);
    await entered.promise;
    const secondResponse = await postJson(api.origin, path, JOIN_REQUEST);
    expect(secondResponse.status).toBe(409);
    expect(apiFailureSchema.parse(await responseJson(secondResponse)).error.code).toBe('ROOM_FULL');

    release.resolve();
    expect((await firstRequest).status).toBe(201);
    expect(matchmaker.reserveCalls).toHaveLength(1);
  });

  it('expires invite and unconsumed second-seat reservations', async () => {
    let now = Date.UTC(2026, 7, 13, 0, 0, 0);
    const clock = () => now;
    const registry = new LiveExperimentRegistry({
      clock,
      inviteTtlMs: 5_000,
      reservationTtlMs: 500,
    });
    const api = await startApi({ clock, registry });
    const created = await createExperiment(api.origin);
    const path = `/api/v1/invitations/${created.body.data.inviteCode}/reservations`;

    expect((await postJson(api.origin, path, JOIN_REQUEST)).status).toBe(201);
    now += 500;
    expect((await postJson(api.origin, path, JOIN_REQUEST)).status).toBe(201);
    expect(api.matchmaker.reserveCalls).toHaveLength(2);

    const laterExperiment = await createExperiment(api.origin);
    now += 5_000;
    const expired = await postJson(
      api.origin,
      `/api/v1/invitations/${laterExperiment.body.data.inviteCode}/reservations`,
      JOIN_REQUEST,
    );
    expect(expired.status).toBe(403);
    expect(apiFailureSchema.parse(await responseJson(expired)).error.code).toBe(
      'RESERVATION_EXPIRED',
    );
  });

  it('never includes invite, reconnect credential, stack, or thrown error text in errors or logs', async () => {
    const events: SafeExperimentApiLogEvent[] = [];
    const logger: ExperimentApiLogger = {
      error: (event) => {
        events.push(event);
        throw new Error('logger reconnect room:logger-secret');
      },
    };
    const matchmaker = new StubMatchmaker();
    const api = await startApi({ logger, matchmaker });
    const created = await createExperiment(api.origin);
    const reconnectCredential = 'room-1:reconnect-secret';
    matchmaker.reserveImplementation = async () => {
      throw new Error(
        `matchmaker invite ${created.body.data.inviteCode} reconnect ${reconnectCredential}`,
      );
    };

    const response = await postJson(
      api.origin,
      `/api/v1/invitations/${created.body.data.inviteCode}/reservations`,
      JOIN_REQUEST,
    );
    expect(response.status).toBe(500);
    const body = apiFailureSchema.parse(await responseJson(response));
    expect(body.error.code).toBe('INTERNAL_ERROR');

    const exposed = JSON.stringify({ body, events });
    expect(exposed).not.toContain(created.body.data.inviteCode);
    expect(exposed).not.toContain(reconnectCredential);
    expect(exposed).not.toContain('matchmaker invite');
    expect(exposed).not.toContain('logger-secret');
    expect(exposed).not.toContain('stack');
    expect(events).toHaveLength(1);
  });

  it('maps malformed JSON through the strict ApiFailure error boundary', async () => {
    const api = await startApi();
    const response = await fetch(`${api.origin}/api/v1/experiments`, {
      body: '{',
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });

    expect(response.status).toBe(400);
    expect(apiFailureSchema.parse(await responseJson(response)).error.code).toBe('INVALID_PAYLOAD');
  });
});
