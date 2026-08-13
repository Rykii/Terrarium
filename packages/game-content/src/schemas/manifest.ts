import { z } from 'zod';

import { safeIntegerSchema, schemaVersionSchema, studyIdSchema } from './primitives.js';

export const authoredContentManifestSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  contentVersion: z.string().regex(/^phase[0-9]+\.[0-9]+$/),
  engineContractVersion: z.literal(1),
  studyId: studyIdSchema,
  observationDays: safeIntegerSchema.min(2),
  advanceCount: safeIntegerSchema.min(1),
  interventionCapacityPerRolePerDay: safeIntegerSchema.min(1),
  reconnectGraceSeconds: safeIntegerSchema.min(1),
  roleBinding: z.literal('LOCK_ON_FIRST_SELECTION'),
  durableSaveResume: z.literal(false),
});

export type AuthoredContentManifest = z.infer<typeof authoredContentManifestSchema>;
