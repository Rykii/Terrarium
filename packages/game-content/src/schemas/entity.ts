import { z } from 'zod';

import {
  authoredQuantitySchema,
  claimIdSchema,
  contentIdSchema,
  nonEmptyStringSchema,
  rosterSlotIdSchema,
  schemaVersionSchema,
  scienceSubjectIdSchema,
  studyIdSchema,
  uniqueArray,
} from './primitives.js';

export const playerFactSchema = z.strictObject({
  text: nonEmptyStringSchema,
  claimIds: uniqueArray(claimIdSchema, 1),
});

export const gameplayParameterSchema = z.strictObject({
  quantity: authoredQuantitySchema,
  classification: z.literal('GAMEPLAY_ONLY'),
  rationale: nonEmptyStringSchema,
});

export const playableEntityDefinitionSchema = z.strictObject({
  schemaVersion: schemaVersionSchema,
  contentId: contentIdSchema,
  rosterSlotId: rosterSlotIdSchema,
  entityKind: z.enum(['species', 'functional_group']),
  scienceSubjectId: scienceSubjectIdSchema,
  science: z.strictObject({
    claimIds: uniqueArray(claimIdSchema),
    playerFacts: z.array(playerFactSchema),
    limitations: z.array(nonEmptyStringSchema),
  }),
  gameplay: z.strictObject({
    role: nonEmptyStringSchema,
    parameters: z.record(nonEmptyStringSchema, gameplayParameterSchema),
  }),
  proxyUsage: z
    .strictObject({
      allowedStudyIds: uniqueArray(studyIdSchema, 1),
    })
    .optional(),
});

export type PlayableEntityDefinition = z.infer<typeof playableEntityDefinitionSchema>;
