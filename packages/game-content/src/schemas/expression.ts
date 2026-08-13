import { z } from 'zod';

import {
  authoredQuantitySchema,
  contentIdSchema,
  environmentVariableIdSchema,
  safeIntegerSchema,
  uniqueArray,
} from './primitives.js';

export const scalarExpressionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('CONSTANT'),
    quantity: authoredQuantitySchema,
  }),
  z.strictObject({
    kind: z.literal('ENVIRONMENT'),
    variableId: environmentVariableIdSchema,
    scope: z.enum(['TARGET_CELL', 'WORLD_AVERAGE']),
  }),
  z.strictObject({
    kind: z.literal('POPULATION'),
    contentId: contentIdSchema,
  }),
  z.strictObject({
    kind: z.literal('DAY'),
  }),
]);

export type ScalarExpression = z.infer<typeof scalarExpressionSchema>;

export const triggerExpressionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ALWAYS') }),
  z.strictObject({
    kind: z.literal('COMPARE'),
    operator: z.enum(['LT', 'LTE', 'EQ', 'GTE', 'GT']),
    left: scalarExpressionSchema,
    right: scalarExpressionSchema,
  }),
]);

export type TriggerExpression = z.infer<typeof triggerExpressionSchema>;

export const modelEffectSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('CHANGE_ENVIRONMENT'),
    variableId: environmentVariableIdSchema,
    target: z.enum(['SELECTED_HEX', 'ALL_CELLS']),
    delta: authoredQuantitySchema,
  }),
  z.strictObject({
    kind: z.literal('CHANGE_POPULATION'),
    contentId: contentIdSchema,
    target: z.enum(['SELECTED_GROUP', 'ALL_GROUPS']),
    delta: authoredQuantitySchema,
  }),
  z.strictObject({
    kind: z.literal('RELOCATE_GROUP'),
  }),
  z.strictObject({
    kind: z.literal('PLACE_REFUGE'),
    beneficiaryContentIds: uniqueArray(contentIdSchema, 1),
    suitabilityBonus: authoredQuantitySchema,
    durationDays: safeIntegerSchema,
  }),
  z.strictObject({
    kind: z.literal('PLACE_EXCLOSURE'),
    excludedContentIds: uniqueArray(contentIdSchema, 1),
    durationDays: safeIntegerSchema,
  }),
]);

export type ModelEffect = z.infer<typeof modelEffectSchema>;
