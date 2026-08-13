import { z } from 'zod';

import {
  claimIdSchema,
  nonEmptyStringSchema,
  schemaVersionSchema,
  scientificConfidenceSchema,
  taxonIdSchema,
  uniqueArray,
} from './primitives.js';

export const dietRecordSchema = z.strictObject({
  consumerId: taxonIdSchema,
  mode: nonEmptyStringSchema,
  resources: z.array(nonEmptyStringSchema).min(1),
  confidence: scientificConfidenceSchema,
  claimIds: uniqueArray(claimIdSchema, 1),
  notes: nonEmptyStringSchema.optional(),
});

export const dietDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  records: z.array(dietRecordSchema),
});

export type DietRecord = z.infer<typeof dietRecordSchema>;
export type DietDocument = z.infer<typeof dietDocumentSchema>;
