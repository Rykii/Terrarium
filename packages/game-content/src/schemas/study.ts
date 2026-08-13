import { z } from 'zod';

import { modelEffectSchema, triggerExpressionSchema } from './expression.js';
import {
  authoredFixedPointSchema,
  authoredQuantitySchema,
  cellIdSchema,
  constraintIdSchema,
  contentIdSchema,
  environmentVariableIdSchema,
  evidenceRuleIdSchema,
  interventionTypeIdSchema,
  nonEmptyStringSchema,
  observationTemplateIdSchema,
  organismGroupIdSchema,
  outcomeRuleIdSchema,
  parameterIdSchema,
  reasonIdSchema,
  rosterSlotIdSchema,
  ruleIdSchema,
  safeIntegerSchema,
  stableTokenSchema,
  studyIdSchema,
  uniqueArray,
} from './primitives.js';

export const environmentVariableDefinitionSchema = z.strictObject({
  variableId: environmentVariableIdSchema,
  unit: z.enum(['ratio', 'mm', 'celsius_milli', 'energy', 'population_milli']),
  minimum: authoredFixedPointSchema,
  maximum: authoredFixedPointSchema,
  bands: z
    .array(
      z.strictObject({
        band: stableTokenSchema,
        maximumInclusive: authoredFixedPointSchema,
      }),
    )
    .min(1),
});

export const environmentProgressionSchema = z.strictObject({
  ruleId: ruleIdSchema,
  variableId: environmentVariableIdSchema,
  targetCellIds: uniqueArray(cellIdSchema, 1),
  deltaPerDay: authoredFixedPointSchema,
});

export const populationProgressionSchema = z.strictObject({
  ruleId: ruleIdSchema,
  stage: z.enum(['REPRODUCTION', 'MORTALITY']),
  targetContentId: contentIdSchema,
  magnitudePerDay: authoredFixedPointSchema,
  minimumPopulation: authoredFixedPointSchema,
  maximumPopulation: authoredFixedPointSchema,
});

export const initialCellDefinitionSchema = z.strictObject({
  cellId: cellIdSchema,
  coordinate: z.strictObject({
    column: safeIntegerSchema.min(0).max(6),
    row: safeIntegerSchema.min(0).max(6),
  }),
  terrain: z.enum(['SHALLOW_WATER', 'MUD', 'RICE', 'BANK', 'DITCH', 'VEGETATION']),
  environment: z
    .array(
      z.strictObject({
        variableId: environmentVariableIdSchema,
        value: authoredFixedPointSchema,
      }),
    )
    .min(1),
});

export const interventionDefinitionSchema = z.strictObject({
  id: interventionTypeIdSchema,
  role: z.enum(['ENVIRONMENTAL', 'BIOLOGICAL']),
  target: z.enum(['WORLD', 'HEX', 'ORGANISM_GROUP']),
  capacityCost: safeIntegerSchema.min(1),
  parameters: z.array(
    z.strictObject({
      id: parameterIdSchema,
      label: nonEmptyStringSchema,
      minimum: authoredQuantitySchema,
      maximum: authoredQuantitySchema,
      step: authoredQuantitySchema,
    }),
  ),
  validationRule: triggerExpressionSchema,
  modelEffects: z.array(modelEffectSchema).min(1),
  playerText: nonEmptyStringSchema,
});

export const studyDefinitionSchema = z.strictObject({
  id: studyIdSchema,
  title: nonEmptyStringSchema,
  researchQuestion: nonEmptyStringSchema,
  observationPeriodDays: safeIntegerSchema.min(2),
  roster: z
    .array(
      z.strictObject({
        slotId: rosterSlotIdSchema,
        entityContentId: contentIdSchema,
        initialGroupId: organismGroupIdSchema,
        initialCellId: cellIdSchema,
        initialPopulation: authoredFixedPointSchema,
        allowed: z.boolean(),
      }),
    )
    .min(1),
  grid: z.strictObject({
    layout: z.literal('HEX_ODD_R'),
    width: z.literal(7),
    height: z.literal(7),
    cells: z.array(initialCellDefinitionSchema).length(49),
  }),
  initialEnvironment: z.strictObject({
    variables: z.array(environmentVariableDefinitionSchema).min(1),
  }),
  simulationRules: z.strictObject({
    environmentProgressions: z.array(environmentProgressionSchema),
    populationProgressions: z.array(populationProgressionSchema),
  }),
  interventions: z.array(interventionDefinitionSchema),
  constraints: z.array(
    z.strictObject({
      id: constraintIdSchema,
      rule: triggerExpressionSchema,
      message: nonEmptyStringSchema,
    }),
  ),
  outcomeRules: z
    .array(
      z.strictObject({
        id: outcomeRuleIdSchema,
        outcome: z.enum(['STABLE', 'RECOVERING', 'DECLINING', 'COLLAPSED', 'INCONCLUSIVE']),
        terminal: z.boolean(),
        priority: safeIntegerSchema,
        when: triggerExpressionSchema,
        reasonIds: uniqueArray(reasonIdSchema, 1),
      }),
    )
    .min(1),
  observationTemplateIds: uniqueArray(observationTemplateIdSchema, 1),
  evidenceRuleIds: uniqueArray(evidenceRuleIdSchema),
});

export type StudyDefinition = z.infer<typeof studyDefinitionSchema>;
export type EnvironmentVariableDefinition = z.infer<typeof environmentVariableDefinitionSchema>;
export type InterventionDefinition = z.infer<typeof interventionDefinitionSchema>;
