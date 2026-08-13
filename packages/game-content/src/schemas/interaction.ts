import { z } from 'zod';

import { modelEffectSchema, triggerExpressionSchema } from './expression.js';
import {
  abstractionIdSchema,
  claimIdSchema,
  contentIdSchema,
  interactionIdSchema,
  safeIntegerSchema,
  uniqueArray,
} from './primitives.js';

export const interactionDefinitionSchema = z.strictObject({
  id: interactionIdSchema,
  actorContentId: contentIdSchema,
  targetContentId: contentIdSchema,
  kind: z.enum([
    'CONSUMPTION',
    'PREDATION',
    'COMPETITION',
    'HABITAT_DEPENDENCY',
    'DECOMPOSITION',
    'INDIRECT_EFFECT',
  ]),
  evidenceClaimIds: uniqueArray(claimIdSchema, 1),
  rule: z.strictObject({
    trigger: triggerExpressionSchema,
    effect: z.array(modelEffectSchema).min(1),
    delayDays: safeIntegerSchema.min(0),
    priority: safeIntegerSchema,
  }),
  abstractionId: abstractionIdSchema,
});

export type InteractionDefinition = z.infer<typeof interactionDefinitionSchema>;
