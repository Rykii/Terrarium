import { z } from 'zod';

import { scienceGateSchema } from './gate.js';
import {
  claimIdSchema,
  nonEmptyStringSchema,
  reviewedDateSchema,
  schemaVersionSchema,
  sourceIdSchema,
  taxonIdSchema,
  uniqueArray,
} from './primitives.js';

const commonNamesSchema = z
  .record(nonEmptyStringSchema, nonEmptyStringSchema)
  .refine((names) => Object.keys(names).length > 0, 'At least one common name is required.');

const nameHistoryEntrySchema = z.strictObject({
  name: nonEmptyStringSchema,
  relationship: nonEmptyStringSchema,
});

export const speciesTaxonRecordSchema = z.strictObject({
  id: taxonIdSchema,
  acceptedScientificName: nonEmptyStringSchema,
  authority: nonEmptyStringSchema,
  rank: z.literal('species'),
  acceptedStatus: z.enum(['ACCEPTED', 'DISPUTED_APPLICATION']),
  kingdom: nonEmptyStringSchema,
  phylum: nonEmptyStringSchema,
  class: nonEmptyStringSchema,
  order: nonEmptyStringSchema,
  family: nonEmptyStringSchema,
  commonNames: commonNamesSchema,
  nameHistory: z.array(nameHistoryEntrySchema),
  nameHistoryScope: nonEmptyStringSchema,
  taxonomicCaution: nonEmptyStringSchema.optional(),
  sourceIds: uniqueArray(sourceIdSchema, 1),
  claimIds: uniqueArray(claimIdSchema, 1),
  scienceGate: scienceGateSchema,
});

export const functionalGroupRecordSchema = z.strictObject({
  id: taxonIdSchema,
  rank: z.literal('functional_group'),
  internalLabel: nonEmptyStringSchema,
  memberTaxonIds: uniqueArray(taxonIdSchema),
  sourceIds: uniqueArray(sourceIdSchema, 1),
  claimIds: uniqueArray(claimIdSchema, 1),
  scienceGate: scienceGateSchema,
});

export const scienceSubjectSchema = z.discriminatedUnion('rank', [
  speciesTaxonRecordSchema,
  functionalGroupRecordSchema,
]);

export const taxonomyDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  reviewedAt: reviewedDateSchema,
  taxa: z.array(speciesTaxonRecordSchema),
  functionalGroups: z.array(functionalGroupRecordSchema),
});

export type SpeciesTaxonRecord = z.infer<typeof speciesTaxonRecordSchema>;
export type FunctionalGroupRecord = z.infer<typeof functionalGroupRecordSchema>;
export type ScienceSubject = z.infer<typeof scienceSubjectSchema>;
export type TaxonomyDocument = z.infer<typeof taxonomyDocumentSchema>;
