import { z } from 'zod';

import {
  claimIdSchema,
  evidenceLevelSchema,
  nonEmptyStringSchema,
  reviewedDateSchema,
  schemaVersionSchema,
  scientificConfidenceSchema,
  sourceIdSchema,
  taxonIdSchema,
  uniqueArray,
} from './primitives.js';

export const evidenceClaimSchema = z.strictObject({
  id: claimIdSchema,
  subjectId: taxonIdSchema,
  category: nonEmptyStringSchema,
  statement: nonEmptyStringSchema,
  evidenceLevel: evidenceLevelSchema,
  confidence: scientificConfidenceSchema,
  sourceIds: uniqueArray(sourceIdSchema, 1),
  locator: nonEmptyStringSchema,
  playerFactEligible: z.boolean(),
});

export const claimsDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  reviewedAt: reviewedDateSchema,
  claims: z.array(evidenceClaimSchema),
});

export type EvidenceClaim = z.infer<typeof evidenceClaimSchema>;
export type ClaimsDocument = z.infer<typeof claimsDocumentSchema>;
