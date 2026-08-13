import { z } from 'zod';

import {
  canonicalIdSchema,
  claimIdSchema,
  nonEmptyStringSchema,
  schemaVersionSchema,
  taxonIdSchema,
  uniqueArray,
} from './primitives.js';

export const geographyRegionSchema = z.strictObject({
  id: canonicalIdSchema,
  label: nonEmptyStringSchema,
  country: nonEmptyStringSchema,
  season: nonEmptyStringSchema,
});

export const geographyRecordSchema = z.strictObject({
  taxonId: taxonIdSchema,
  japan: nonEmptyStringSchema,
  kanto: nonEmptyStringSchema,
  seasonFit: nonEmptyStringSchema,
  claimIds: uniqueArray(claimIdSchema, 1),
});

export const geographyDocumentSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  region: geographyRegionSchema,
  records: z.array(geographyRecordSchema),
});

export type GeographyRegion = z.infer<typeof geographyRegionSchema>;
export type GeographyRecord = z.infer<typeof geographyRecordSchema>;
export type GeographyDocument = z.infer<typeof geographyDocumentSchema>;
