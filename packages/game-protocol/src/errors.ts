import { z } from 'zod';

import { PROTOCOL_ERROR_CODES, PROTOCOL_VERSION, SESSION_NOTICE_CODES } from './constants';
import {
  protocolStringSchema,
  protocolUnsignedIntegerSchema,
  safeDetailsSchema,
  withProtocolKeyGuard,
} from './validation';

export const protocolErrorCodeSchema = z.enum(PROTOCOL_ERROR_CODES);

export const protocolErrorSchema = withProtocolKeyGuard(
  z.strictObject({
    code: protocolErrorCodeSchema,
    message: protocolStringSchema,
    retryable: z.boolean(),
    details: safeDetailsSchema.optional(),
  }),
).readonly();

export type ProtocolError = z.infer<typeof protocolErrorSchema>;

export const commandAcceptedSchema = withProtocolKeyGuard(
  z.strictObject({
    commandId: z.uuidv4(),
    revision: protocolUnsignedIntegerSchema,
  }),
).readonly();

export const commandRejectedSchema = withProtocolKeyGuard(
  z.strictObject({
    commandId: z.uuidv4().optional(),
    revision: protocolUnsignedIntegerSchema,
    error: protocolErrorSchema,
  }),
).readonly();

export const sessionNoticeSchema = withProtocolKeyGuard(
  z.strictObject({
    code: z.enum(SESSION_NOTICE_CODES),
    text: protocolStringSchema,
  }),
).readonly();

export type CommandAccepted = z.infer<typeof commandAcceptedSchema>;
export type CommandRejected = z.infer<typeof commandRejectedSchema>;
export type CommandResult = CommandAccepted | CommandRejected;
export type SessionNotice = z.infer<typeof sessionNoticeSchema>;

export const apiFailureSchema = withProtocolKeyGuard(
  z.strictObject({
    ok: z.literal(false),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    error: protocolErrorSchema,
  }),
).readonly();

export type ApiFailure = z.infer<typeof apiFailureSchema>;
