import { z } from 'zod';

import { triggerExpressionSchema } from './expression.js';
import {
  abstractionIdSchema,
  claimIdSchema,
  evidenceRuleIdSchema,
  nonEmptyStringSchema,
  observationTemplateIdSchema,
  safeIntegerSchema,
  signalIdSchema,
  uniqueArray,
} from './primitives.js';

export const observationTemplateSchema = z.strictObject({
  id: observationTemplateIdSchema,
  role: z.enum(['ENVIRONMENTAL', 'BIOLOGICAL']),
  trigger: triggerExpressionSchema,
  salience: safeIntegerSchema.min(0).max(1_000),
  cooldownDays: safeIntegerSchema.min(0),
  signalId: signalIdSchema,
  presentation: z.strictObject({
    qualitativeText: nonEmptyStringSchema,
    trend: z.enum(['RISING', 'FALLING', 'STABLE', 'UNCERTAIN']),
    precision: z.enum(['QUALITATIVE', 'BANDED', 'MEASURED']),
  }),
  publicClaimIds: uniqueArray(claimIdSchema),
});

export const evidenceRuleSchema = z.strictObject({
  id: evidenceRuleIdSchema,
  hypothesisTag: nonEmptyStringSchema,
  signalIds: uniqueArray(signalIdSchema, 1),
  abstractionIds: uniqueArray(abstractionIdSchema, 1),
  outcome: z.enum([
    'INSUFFICIENT',
    'CONTRADICTED',
    'WEAKLY_SUPPORTED',
    'SUPPORTED',
    'STRONGLY_SUPPORTED',
  ]),
  minimumIndependentSignals: safeIntegerSchema.min(1),
});

export type ObservationTemplate = z.infer<typeof observationTemplateSchema>;
export type EvidenceRule = z.infer<typeof evidenceRuleSchema>;
