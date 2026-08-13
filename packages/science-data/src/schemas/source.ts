import { z } from 'zod';

import {
  nonEmptyStringSchema,
  reviewedDateSchema,
  schemaVersionSchema,
  sourceIdSchema,
} from './primitives.js';

export const sourceKindSchema = z.enum([
  'AUTHORITY_DATABASE',
  'AGGREGATOR_DATABASE',
  'PRIMARY_TAXONOMY',
  'PRIMARY_RESEARCH',
  'EXPERT_REVISION',
]);

export const sourceRecordSchema = z.strictObject({
  id: sourceIdSchema,
  kind: sourceKindSchema,
  citation: nonEmptyStringSchema,
  year: z.number().finite().int().min(1700),
  doi: nonEmptyStringSchema.optional(),
  url: z.url().refine((url) => url.startsWith('https://'), 'Source URL must use HTTPS.'),
  accessedAt: reviewedDateSchema,
  reviewedAt: reviewedDateSchema,
  notes: nonEmptyStringSchema,
});

export const sourcesDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  reviewedAt: reviewedDateSchema,
  sources: z.array(sourceRecordSchema),
});

export type SourceKind = z.infer<typeof sourceKindSchema>;
export type SourceRecord = z.infer<typeof sourceRecordSchema>;
export type SourcesDocument = z.infer<typeof sourcesDocumentSchema>;
