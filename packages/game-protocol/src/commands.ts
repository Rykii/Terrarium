import { z } from 'zod';

import {
  CLIENT_MESSAGE_TYPES,
  OBSERVER_ROLES,
  PROTOCOL_VERSION,
  type ClientMessageType,
} from './constants';
import {
  protocolIdSchema,
  protocolUnsignedIntegerSchema,
  withProtocolKeyGuard,
} from './validation';

const plainTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_000)
  .refine(
    (value) =>
      Array.from(value).every((character) => {
        const codePoint = character.codePointAt(0) ?? 0;
        return (
          codePoint === 9 ||
          codePoint === 10 ||
          codePoint === 13 ||
          (codePoint >= 32 && (codePoint < 127 || codePoint > 159))
        );
      }),
    { message: 'Control characters are not allowed' },
  );

const tagSchema = z.string().trim().min(1).max(40);
const emptyParametersSchema = z.strictObject({});

const interventionBaseShape = {
  interventionId: protocolIdSchema,
  targetId: protocolIdSchema,
};

export const interventionProposalPayloadSchema = withProtocolKeyGuard(
  z.discriminatedUnion('typeId', [
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.environment.irrigate-patch'),
      parameters: emptyParametersSchema,
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.environment.drain-patch'),
      parameters: emptyParametersSchema,
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.environment.shade-patch'),
      parameters: emptyParametersSchema,
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.environment.no-intervention'),
      parameters: emptyParametersSchema,
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.biological.relocate-cluster'),
      parameters: z.strictObject({ destinationCellId: protocolIdSchema }),
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.biological.place-refuge'),
      parameters: emptyParametersSchema,
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.biological.temporary-exclosure'),
      parameters: emptyParametersSchema,
    }),
    z.strictObject({
      ...interventionBaseShape,
      typeId: z.literal('intervention.biological.no-intervention'),
      parameters: emptyParametersSchema,
    }),
  ]),
);

export const selectRolePayloadSchema = z.strictObject({ role: z.enum(OBSERVER_ROLES) });
export const setReadyPayloadSchema = z.strictObject({ ready: z.boolean() });
export const createHypothesisPayloadSchema = z.strictObject({
  text: plainTextSchema,
  tags: z
    .array(tagSchema)
    .max(12)
    .refine((tags) => new Set(tags).size === tags.length, 'Hypothesis tags must be unique'),
});
export const shareObservationPayloadSchema = z.strictObject({
  observationId: protocolIdSchema,
});
export const cancelInterventionPayloadSchema = z.strictObject({
  interventionId: protocolIdSchema,
});
export const completeWatchPayloadSchema = z.strictObject({ playbackId: protocolIdSchema });

export function createCommandEnvelopeSchema<TPayload extends z.ZodType>(payloadSchema: TPayload) {
  return withProtocolKeyGuard(
    z.strictObject({
      protocolVersion: z.literal(PROTOCOL_VERSION),
      commandId: z.uuidv4(),
      expectedRevision: protocolUnsignedIntegerSchema,
      payload: payloadSchema,
    }),
  );
}

export const selectRoleCommandSchema = createCommandEnvelopeSchema(selectRolePayloadSchema);
export const setLobbyReadyCommandSchema = createCommandEnvelopeSchema(setReadyPayloadSchema);
export const createHypothesisCommandSchema = createCommandEnvelopeSchema(
  createHypothesisPayloadSchema,
);
export const shareObservationCommandSchema = createCommandEnvelopeSchema(
  shareObservationPayloadSchema,
);
export const proposeInterventionCommandSchema = createCommandEnvelopeSchema(
  interventionProposalPayloadSchema,
);
export const cancelInterventionCommandSchema = createCommandEnvelopeSchema(
  cancelInterventionPayloadSchema,
);
export const setAdvanceReadyCommandSchema = createCommandEnvelopeSchema(setReadyPayloadSchema);
export const completeWatchCommandSchema = createCommandEnvelopeSchema(completeWatchPayloadSchema);
export const setContinueReadyCommandSchema = createCommandEnvelopeSchema(setReadyPayloadSchema);

export const clientCommandSchemas = {
  [CLIENT_MESSAGE_TYPES.SELECT_ROLE]: selectRoleCommandSchema,
  [CLIENT_MESSAGE_TYPES.SET_LOBBY_READY]: setLobbyReadyCommandSchema,
  [CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS]: createHypothesisCommandSchema,
  [CLIENT_MESSAGE_TYPES.SHARE_OBSERVATION]: shareObservationCommandSchema,
  [CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION]: proposeInterventionCommandSchema,
  [CLIENT_MESSAGE_TYPES.CANCEL_INTERVENTION]: cancelInterventionCommandSchema,
  [CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY]: setAdvanceReadyCommandSchema,
  [CLIENT_MESSAGE_TYPES.COMPLETE_WATCH]: completeWatchCommandSchema,
  [CLIENT_MESSAGE_TYPES.SET_CONTINUE_READY]: setContinueReadyCommandSchema,
} as const;

export const clientCommandSchema = withProtocolKeyGuard(
  z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.SELECT_ROLE),
      command: selectRoleCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.SET_LOBBY_READY),
      command: setLobbyReadyCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS),
      command: createHypothesisCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.SHARE_OBSERVATION),
      command: shareObservationCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION),
      command: proposeInterventionCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.CANCEL_INTERVENTION),
      command: cancelInterventionCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY),
      command: setAdvanceReadyCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.COMPLETE_WATCH),
      command: completeWatchCommandSchema,
    }),
    z.strictObject({
      type: z.literal(CLIENT_MESSAGE_TYPES.SET_CONTINUE_READY),
      command: setContinueReadyCommandSchema,
    }),
  ]),
);

export type CommandEnvelope<TPayload> = Readonly<{
  protocolVersion: typeof PROTOCOL_VERSION;
  commandId: string;
  expectedRevision: number;
  payload: TPayload;
}>;

export type InterventionProposalPayload = Readonly<
  z.infer<typeof interventionProposalPayloadSchema>
>;
export type ClientCommand = Readonly<z.infer<typeof clientCommandSchema>>;
export type SelectRoleCommand = Readonly<z.infer<typeof selectRoleCommandSchema>>;
export type SetLobbyReadyCommand = Readonly<z.infer<typeof setLobbyReadyCommandSchema>>;
export type CreateHypothesisCommand = Readonly<z.infer<typeof createHypothesisCommandSchema>>;
export type ShareObservationCommand = Readonly<z.infer<typeof shareObservationCommandSchema>>;
export type ProposeInterventionCommand = Readonly<z.infer<typeof proposeInterventionCommandSchema>>;
export type CancelInterventionCommand = Readonly<z.infer<typeof cancelInterventionCommandSchema>>;
export type SetAdvanceReadyCommand = Readonly<z.infer<typeof setAdvanceReadyCommandSchema>>;
export type CompleteWatchCommand = Readonly<z.infer<typeof completeWatchCommandSchema>>;
export type SetContinueReadyCommand = Readonly<z.infer<typeof setContinueReadyCommandSchema>>;
export type ClientCommandFor<TType extends ClientMessageType> = z.infer<
  (typeof clientCommandSchemas)[TType]
>;
