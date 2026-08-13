import { z } from 'zod';

import {
  abstractionIdSchema,
  claimIdSchema,
  nonEmptyStringSchema,
  uniqueArray,
} from './primitives.js';

export const gameplayAbstractionSchema = z.strictObject({
  id: abstractionIdSchema,
  evidenceClaimIds: uniqueArray(claimIdSchema, 1),
  evidence: nonEmptyStringSchema,
  model: nonEmptyStringSchema,
  abstraction: nonEmptyStringSchema,
  confidence: z.enum(['HIGH', 'MEDIUM']),
  parameterClass: z.literal('GAMEPLAY_ONLY'),
});

export type GameplayAbstraction = z.infer<typeof gameplayAbstractionSchema>;
