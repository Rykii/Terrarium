import { z } from 'zod';

import {
  claimIdSchema,
  nonEmptyStringSchema,
  schemaVersionSchema,
  scientificConfidenceSchema,
  taxonIdSchema,
  uniqueArray,
} from './primitives.js';

const habitatFields = {
  uses: z.array(nonEmptyStringSchema).min(1),
  dependency: nonEmptyStringSchema,
  confidence: scientificConfidenceSchema,
  claimIds: uniqueArray(claimIdSchema, 1),
};

export const speciesHabitatRecordSchema = z.strictObject({
  taxonId: taxonIdSchema,
  ...habitatFields,
});

export const functionalGroupHabitatRecordSchema = z.strictObject({
  functionalGroupId: taxonIdSchema,
  ...habitatFields,
});

export const habitatRecordSchema = z.union([
  speciesHabitatRecordSchema,
  functionalGroupHabitatRecordSchema,
]);

export const habitatDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  habitats: z.array(habitatRecordSchema),
});

export type SpeciesHabitatRecord = z.infer<typeof speciesHabitatRecordSchema>;
export type FunctionalGroupHabitatRecord = z.infer<typeof functionalGroupHabitatRecordSchema>;
export type HabitatRecord = z.infer<typeof habitatRecordSchema>;
export type HabitatDocument = z.infer<typeof habitatDocumentSchema>;
