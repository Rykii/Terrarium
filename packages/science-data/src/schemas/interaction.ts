import { z } from 'zod';

import {
  claimIdSchema,
  interactionIdSchema,
  interactionModelNodeIdSchema,
  nonEmptyStringSchema,
  schemaVersionSchema,
  scientificConfidenceSchema,
  taxonIdSchema,
  uniqueArray,
} from './primitives.js';

export const interactionModelNodeSchema = z.strictObject({
  id: interactionModelNodeIdSchema,
  kind: z.enum(['ENVIRONMENTAL_FACTOR', 'MODEL_INDEX']),
  description: nonEmptyStringSchema,
});

export const scientificInteractionSchema = z.strictObject({
  id: interactionIdSchema,
  actorId: z.union([taxonIdSchema, interactionModelNodeIdSchema]),
  type: nonEmptyStringSchema,
  targetId: z.union([taxonIdSchema, interactionModelNodeIdSchema]),
  evidence: nonEmptyStringSchema,
  confidence: scientificConfidenceSchema,
  claimIds: uniqueArray(claimIdSchema, 1),
  modelDirection: nonEmptyStringSchema,
  abstraction: nonEmptyStringSchema,
});

export const interactionsDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  modelNodes: z.array(interactionModelNodeSchema),
  interactions: z.array(scientificInteractionSchema),
});

export type InteractionModelNode = z.infer<typeof interactionModelNodeSchema>;
export type ScientificInteraction = z.infer<typeof scientificInteractionSchema>;
export type InteractionsDocument = z.infer<typeof interactionsDocumentSchema>;
