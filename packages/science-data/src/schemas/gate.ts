import { z } from 'zod';

import {
  claimIdSchema,
  gateStatusSchema,
  nonEmptyStringSchema,
  playerVisibilitySchema,
  uniqueArray,
} from './primitives.js';

export const prohibitedPresentationSchema = z.enum([
  'SCIENTIFIC_NAME',
  'SPECIES_LEVEL_FACT',
  'LOW_CONFIDENCE_FACT',
]);

export const functionalGroupProxyPolicySchema = z.strictObject({
  allowedUse: z.literal('FUNCTIONAL_GROUP_PROXY_ONLY'),
  publicLabel: nonEmptyStringSchema,
  prohibitedPresentation: uniqueArray(prohibitedPresentationSchema),
});

export const scienceGateSchema = z.strictObject({
  gateStatus: gateStatusSchema,
  playerVisibility: playerVisibilitySchema,
  taxonomy: gateStatusSchema,
  geography: gateStatusSchema,
  habitat: gateStatusSchema,
  dietInteraction: gateStatusSchema,
  gameplayAbstraction: gateStatusSchema,
  approvedClaimIds: uniqueArray(claimIdSchema),
  blockedClaimIds: uniqueArray(claimIdSchema),
  proxyPolicy: functionalGroupProxyPolicySchema.optional(),
  decision: nonEmptyStringSchema,
});

export type ProhibitedPresentation = z.infer<typeof prohibitedPresentationSchema>;
export type FunctionalGroupProxyPolicy = z.infer<typeof functionalGroupProxyPolicySchema>;
export type ScienceGate = z.infer<typeof scienceGateSchema>;
