import { describe, expect, it } from 'vitest';

import {
  CLIENT_MESSAGE_TYPES,
  ENGINE_CONTRACT_VERSION,
  INTERVENTION_TARGETS,
  INTERVENTION_TYPE_IDS,
  OUTCOME_STATUSES,
  PROTOCOL_ERROR_CODES,
  PROTOCOL_VERSION,
  SERVER_MESSAGE_TYPES,
  STUDY_ID,
  STUDY_OUTCOMES,
  apiFailureSchema,
  cancelInterventionCommandSchema,
  clientCommandSchema,
  commandRejectedSchema,
  completeWatchCommandSchema,
  createHypothesisCommandSchema,
  createExperimentRequestSchema,
  createExperimentResponseDataSchema,
  createExperimentSuccessSchema,
  joinExperimentRequestSchema,
  joinExperimentResponseDataSchema,
  joinExperimentSuccessSchema,
  liveConnectionContractV1Schema,
  liveReconnectionTokenSchema,
  proposeInterventionCommandSchema,
  protocolErrorSchema,
  selectRoleCommandSchema,
  setAdvanceReadyCommandSchema,
  setContinueReadyCommandSchema,
  setLobbyReadyCommandSchema,
  shareObservationCommandSchema,
} from './index';

const COMMAND_ID = 'be8f196d-0a3a-4b36-8bf4-d72ff990d413';

const reservation = {
  name: 'terrarium',
  sessionId: 'session-a',
  roomId: 'experiment-a',
  processId: 'process-a',
};

const createResponseData = {
  experimentId: 'experiment-a',
  seatId: 'SEAT_A',
  inviteCode: 'ABC123',
  inviteUrl: 'https://terrarium.test/invitations/ABC123',
  seatReservation: reservation,
  reservationExpiresAt: '2026-08-13T12:00:00Z',
} as const;

const joinResponseData = {
  experimentId: 'experiment-a',
  seatId: 'SEAT_B',
  seatReservation: reservation,
  reservationExpiresAt: '2026-08-13T12:00:00Z',
} as const;

describe('HTTP protocol v1', () => {
  it('parses the exact create request and immutable success response', () => {
    const request = createExperimentRequestSchema.parse({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: 'sha256-content',
      studyId: STUDY_ID,
    });
    const response = createExperimentSuccessSchema.parse({
      ok: true,
      protocolVersion: PROTOCOL_VERSION,
      data: createResponseData,
    });

    expect(request).toEqual({
      protocolVersion: 1,
      engineContractVersion: 1,
      contentHash: 'sha256-content',
      studyId: STUDY_ID,
    });
    expect(Object.isFrozen(response)).toBe(true);
    expect(Object.isFrozen(response.data)).toBe(true);
  });

  it.each([
    ['create', createExperimentResponseDataSchema, createResponseData],
    ['join', joinExperimentResponseDataSchema, joinResponseData],
  ] as const)('requires an exact server-issued seat identity in %s data', (_name, schema, data) => {
    expect(schema.parse(data).seatId).toBe(data.seatId);

    const missingSeatId: Record<string, unknown> = { ...data };
    delete missingSeatId.seatId;
    expect(schema.safeParse(missingSeatId).success).toBe(false);
    expect(schema.safeParse({ ...data, seatId: 'SEAT_C' }).success).toBe(false);
    expect(schema.safeParse({ ...data, unknownField: true }).success).toBe(false);
  });

  it.each([
    ['unknown request field', { extra: true }],
    ['wrong protocol version', { protocolVersion: 2 }],
    ['wrong engine contract', { engineContractVersion: 2 }],
    ['wrong study', { studyId: 'study.other.invalid' }],
  ])('rejects %s', (_name, override) => {
    expect(
      createExperimentRequestSchema.safeParse({
        protocolVersion: 1,
        engineContractVersion: 1,
        contentHash: 'sha256-content',
        studyId: STUDY_ID,
        ...override,
      }).success,
    ).toBe(false);
  });

  it('validates only ephemeral live reconnect credentials', () => {
    expect(liveReconnectionTokenSchema.parse('experiment-a:opaque-token')).toBe(
      'experiment-a:opaque-token',
    );
    expect(liveReconnectionTokenSchema.safeParse('durable-resume-code').success).toBe(false);
  });

  it('parses join reservation and exact live connection contracts', () => {
    expect(
      joinExperimentRequestSchema.parse({
        protocolVersion: 1,
        engineContractVersion: 1,
        contentHash: 'sha256-content',
      }),
    ).toMatchObject({ protocolVersion: 1 });
    expect(
      joinExperimentSuccessSchema.parse({
        ok: true,
        protocolVersion: 1,
        data: joinResponseData,
      }),
    ).toMatchObject({ data: { experimentId: 'experiment-a', seatId: 'SEAT_B' } });
    expect(
      liveConnectionContractV1Schema.safeParse({
        protocolVersion: 1,
        engineContractVersion: 2,
        contentHash: 'sha256-content',
      }).success,
    ).toBe(false);
  });
});

describe('commands', () => {
  it('accepts a strict envelope with a UUID v4 and exact version', () => {
    expect(
      selectRoleCommandSchema.parse({
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 0,
        payload: { role: 'ENVIRONMENTAL' },
      }),
    ).toMatchObject({ payload: { role: 'ENVIRONMENTAL' } });
  });

  it.each([
    ['unknown envelope field', { extra: true }],
    ['wrong version', { protocolVersion: 2 }],
    ['non-v4 UUID', { commandId: '00000000-0000-1000-8000-000000000000' }],
    ['NaN revision', { expectedRevision: Number.NaN }],
    ['infinite revision', { expectedRevision: Number.POSITIVE_INFINITY }],
    ['negative zero revision', { expectedRevision: -0 }],
  ])('rejects %s', (_name, override) => {
    expect(
      selectRoleCommandSchema.safeParse({
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 0,
        payload: { role: 'ENVIRONMENTAL' },
        ...override,
      }).success,
    ).toBe(false);
  });

  it('rejects unknown nested payload fields', () => {
    expect(
      selectRoleCommandSchema.safeParse({
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 0,
        payload: { role: 'ENVIRONMENTAL', roleHint: 'BIOLOGICAL' },
      }).success,
    ).toBe(false);
  });

  it('rejects prototype-pollution keys in strict command payloads', () => {
    const payload = JSON.parse('{"role":"ENVIRONMENTAL","__proto__":{"polluted":true}}') as unknown;
    expect(
      selectRoleCommandSchema.safeParse({
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 0,
        payload,
      }).success,
    ).toBe(false);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });

  it.each([
    [setLobbyReadyCommandSchema, { ready: true }],
    [createHypothesisCommandSchema, { text: 'Water may affect movement.', tags: ['water'] }],
    [shareObservationCommandSchema, { observationId: 'observation-a' }],
    [cancelInterventionCommandSchema, { interventionId: 'intervention-a' }],
    [setAdvanceReadyCommandSchema, { ready: true }],
    [completeWatchCommandSchema, { playbackId: 'playback-a' }],
    [setContinueReadyCommandSchema, { ready: true }],
  ] as const)('parses every non-intervention command payload', (schema, payload) => {
    expect(
      schema.safeParse({
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 7,
        payload,
      }).success,
    ).toBe(true);
  });

  it('rejects overlong free text', () => {
    expect(
      createHypothesisCommandSchema.safeParse({
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 7,
        payload: { text: 'x'.repeat(2_001), tags: [] },
      }).success,
    ).toBe(false);
  });

  it.each(INTERVENTION_TYPE_IDS)('parses the %s discriminant with strict parameters', (typeId) => {
    const parameters =
      typeId === 'intervention.biological.relocate-cluster'
        ? { destinationCellId: 'cell.1.2' }
        : {};
    const result = proposeInterventionCommandSchema.safeParse({
      protocolVersion: 1,
      commandId: COMMAND_ID,
      expectedRevision: 3,
      payload: {
        interventionId: 'intervention-instance-a',
        typeId,
        targetId: 'cell.1.1',
        parameters,
      },
    });

    expect(result.success).toBe(true);
  });

  it('rejects arbitrary intervention parameters and mismatched discriminants', () => {
    const base = {
      protocolVersion: 1,
      commandId: COMMAND_ID,
      expectedRevision: 3,
      payload: {
        interventionId: 'intervention-instance-a',
        typeId: 'intervention.environment.irrigate-patch',
        targetId: 'cell.1.1',
        parameters: { amount: 999 },
      },
    };

    expect(proposeInterventionCommandSchema.safeParse(base).success).toBe(false);
    expect(
      proposeInterventionCommandSchema.safeParse({
        ...base,
        payload: { ...base.payload, typeId: 'intervention.environment.accepted-name' },
      }).success,
    ).toBe(false);
  });

  it('exposes the Colyseus message type as the command discriminator', () => {
    const result = clientCommandSchema.parse({
      type: CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY,
      command: {
        protocolVersion: 1,
        commandId: COMMAND_ID,
        expectedRevision: 4,
        payload: { ready: true },
      },
    });

    expect(result.type).toBe('day.advance.setReady');
  });
});

describe('messages and errors', () => {
  it('publishes the canonical message and error constants', () => {
    expect(Object.values(CLIENT_MESSAGE_TYPES)).toHaveLength(9);
    expect(Object.values(SERVER_MESSAGE_TYPES)).toEqual([
      'command.accepted',
      'command.rejected',
      'session.notice',
    ]);
    expect(PROTOCOL_ERROR_CODES).toContain('ROLE_LOCKED');
    expect(PROTOCOL_ERROR_CODES).toContain('COMMAND_ID_REUSED');
    expect(INTERVENTION_TARGETS).toEqual(['WORLD', 'HEX', 'ORGANISM_GROUP']);
    expect(OUTCOME_STATUSES).toEqual(['NONE', 'FINAL']);
    expect(STUDY_OUTCOMES).toEqual([
      'STABLE',
      'RECOVERING',
      'DECLINING',
      'COLLAPSED',
      'INCONCLUSIVE',
    ]);
  });

  it('parses a safe protocol error and rejects unsafe detail values', () => {
    expect(
      protocolErrorSchema.parse({
        code: 'STALE_REVISION',
        message: 'State changed',
        retryable: true,
        details: { revision: 5, phase: 'OBSERVING' },
      }),
    ).toMatchObject({ code: 'STALE_REVISION' });

    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, -0]) {
      expect(
        protocolErrorSchema.safeParse({
          code: 'INTERNAL_ERROR',
          message: 'Safe message',
          retryable: false,
          details: { value },
        }).success,
      ).toBe(false);
    }
  });

  it('rejects unknown error fields and forbidden detail keys', () => {
    expect(
      commandRejectedSchema.safeParse({
        revision: 1,
        error: {
          code: 'INVALID_PAYLOAD',
          message: 'Invalid command',
          retryable: false,
          stack: 'secret',
        },
      }).success,
    ).toBe(false);

    const pollutedDetails = JSON.parse('{"__proto__":"unsafe"}') as unknown;
    expect(
      apiFailureSchema.safeParse({
        ok: false,
        protocolVersion: 1,
        error: {
          code: 'INVALID_PAYLOAD',
          message: 'Invalid command',
          retryable: false,
          details: pollutedDetails,
        },
      }).success,
    ).toBe(false);
  });
});
