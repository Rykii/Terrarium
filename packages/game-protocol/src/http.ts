import { z } from 'zod';

import { ENGINE_CONTRACT_VERSION, PROTOCOL_VERSION, SEAT_IDS, STUDY_ID } from './constants';
import { apiFailureSchema } from './errors';
import { contentHashSchema, protocolIdSchema, withProtocolKeyGuard } from './validation';

export const inviteCodeSchema = z.string().min(1).max(64);
export const joinExperimentPathParamsSchema = withProtocolKeyGuard(
  z.strictObject({ inviteCode: inviteCodeSchema }),
).readonly();

/**
 * The exact Colyseus 0.17 seat reservation consumed by
 * `Client.consumeSeatReservation()`. Optional fields mirror the locked SDK's
 * `ISeatReservation`; unknown transport fields are rejected.
 */
export const seatReservationV1Schema = withProtocolKeyGuard(
  z.strictObject({
    name: protocolIdSchema,
    sessionId: protocolIdSchema,
    roomId: protocolIdSchema,
    publicAddress: z.string().min(1).max(512).optional(),
    processId: protocolIdSchema.optional(),
    reconnectionToken: z.string().min(1).max(512).optional(),
    devMode: z.boolean().optional(),
  }),
).readonly();

export type SeatReservationV1 = z.infer<typeof seatReservationV1Schema>;

export const liveConnectionContractV1Schema = withProtocolKeyGuard(
  z.strictObject({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    engineContractVersion: z.literal(ENGINE_CONTRACT_VERSION),
    contentHash: contentHashSchema,
  }),
).readonly();

export type LiveConnectionContractV1 = z.infer<typeof liveConnectionContractV1Schema>;

/**
 * Ephemeral Colyseus live-room token accepted by `Client.reconnect(token)`.
 * This is deliberately a credential string, not a durable resume/checkpoint DTO.
 */
export const liveReconnectionTokenSchema = z
  .string()
  .min(3)
  .max(512)
  .regex(/^[^:\s]+:[^\s]+$/, 'Expected a Colyseus roomId:reconnectionToken credential');

export type LiveReconnectionToken = z.infer<typeof liveReconnectionTokenSchema>;

export const createExperimentRequestSchema = withProtocolKeyGuard(
  z.strictObject({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    engineContractVersion: z.literal(ENGINE_CONTRACT_VERSION),
    contentHash: contentHashSchema,
    studyId: z.literal(STUDY_ID),
  }),
).readonly();

export const createExperimentResponseDataSchema = withProtocolKeyGuard(
  z.strictObject({
    experimentId: protocolIdSchema,
    seatId: z.enum(SEAT_IDS),
    inviteCode: inviteCodeSchema,
    inviteUrl: z.url(),
    seatReservation: seatReservationV1Schema,
    reservationExpiresAt: z.iso.datetime({ offset: true }),
  }),
).readonly();

export const joinExperimentRequestSchema = withProtocolKeyGuard(
  z.strictObject({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    engineContractVersion: z.literal(ENGINE_CONTRACT_VERSION),
    contentHash: contentHashSchema,
  }),
).readonly();

export const joinExperimentResponseDataSchema = withProtocolKeyGuard(
  z.strictObject({
    experimentId: protocolIdSchema,
    seatId: z.enum(SEAT_IDS),
    seatReservation: seatReservationV1Schema,
    reservationExpiresAt: z.iso.datetime({ offset: true }),
  }),
).readonly();

export function createApiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return withProtocolKeyGuard(
    z.strictObject({
      ok: z.literal(true),
      protocolVersion: z.literal(PROTOCOL_VERSION),
      data: dataSchema,
    }),
  ).readonly();
}

export const createExperimentSuccessSchema = createApiSuccessSchema(
  createExperimentResponseDataSchema,
);
export const joinExperimentSuccessSchema = createApiSuccessSchema(joinExperimentResponseDataSchema);

export const createExperimentApiResponseSchema = z.union([
  createExperimentSuccessSchema,
  apiFailureSchema,
]);
export const joinExperimentApiResponseSchema = z.union([
  joinExperimentSuccessSchema,
  apiFailureSchema,
]);

export type CreateExperimentRequest = z.infer<typeof createExperimentRequestSchema>;
export type CreateExperimentResponse = z.infer<typeof createExperimentResponseDataSchema>;
export type CreateExperimentApiResponse = z.infer<typeof createExperimentApiResponseSchema>;
export type JoinExperimentRequest = z.infer<typeof joinExperimentRequestSchema>;
export type JoinExperimentResponse = z.infer<typeof joinExperimentResponseDataSchema>;
export type JoinExperimentApiResponse = z.infer<typeof joinExperimentApiResponseSchema>;
export type ApiSuccess<TData> = Readonly<{
  ok: true;
  protocolVersion: typeof PROTOCOL_VERSION;
  data: TData;
}>;
