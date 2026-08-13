import { z } from 'zod';

export const schemaVersionSchema = z.literal(1);
export const nonEmptyStringSchema = z.string().trim().min(1);
export const stableTokenSchema = z.string().regex(/^[A-Z][A-Z0-9_]*$/);

export type ContentId = `organism.${string}.${string}`;
export type RosterSlotId = `slot.${string}.${string}`;
export type StudyId = `study.${string}.${string}`;
export type ScienceSubjectId = `taxon.${string}.${string}`;
export type InteractionId = `interaction.${string}.${string}`;
export type AbstractionId = `abstraction.${string}.${string}`;
export type ObservationTemplateId = `observation.${string}.${string}`;
export type EvidenceRuleId = `evidence-rule.${string}.${string}`;
export type EnvironmentVariableId = `environment.${string}.${string}`;
export type RuleId = `rule.${string}.${string}`;
export type CellId = `cell.${string}.${string}`;
export type OrganismGroupId = `group.${string}.${string}`;
export type InterventionTypeId = `intervention.${'environment' | 'biological'}.${string}`;
export type ParameterId = `parameter.${string}.${string}`;
export type ConstraintId = `constraint.${string}.${string}`;
export type OutcomeRuleId = `outcome-rule.${string}.${string}`;
export type ReasonId = `reason.${string}.${string}`;
export type SignalId = `signal.${string}.${string}`;

function canonicalId<T extends string>(prefix: string): z.ZodType<T> {
  return z
    .string()
    .max(96)
    .regex(new RegExp(`^${prefix}\\.[a-z0-9-]+\\.[a-z0-9-]+$`)) as unknown as z.ZodType<T>;
}

export const contentIdSchema = canonicalId<ContentId>('organism');
export const rosterSlotIdSchema = canonicalId<RosterSlotId>('slot');
export const studyIdSchema = canonicalId<StudyId>('study');
export const scienceSubjectIdSchema = canonicalId<ScienceSubjectId>('taxon');
export const interactionIdSchema = canonicalId<InteractionId>('interaction');
export const abstractionIdSchema = canonicalId<AbstractionId>('abstraction');
export const observationTemplateIdSchema = canonicalId<ObservationTemplateId>('observation');
export const evidenceRuleIdSchema = canonicalId<EvidenceRuleId>('evidence-rule');
export const environmentVariableIdSchema = canonicalId<EnvironmentVariableId>('environment');
export const ruleIdSchema = canonicalId<RuleId>('rule');
export const cellIdSchema = canonicalId<CellId>('cell');
export const organismGroupIdSchema = canonicalId<OrganismGroupId>('group');
export const interventionTypeIdSchema = z
  .string()
  .max(96)
  .regex(/^intervention\.(environment|biological)\.[a-z0-9-]+$/) as z.ZodType<InterventionTypeId>;
export const parameterIdSchema = canonicalId<ParameterId>('parameter');
export const constraintIdSchema = canonicalId<ConstraintId>('constraint');
export const outcomeRuleIdSchema = canonicalId<OutcomeRuleId>('outcome-rule');
export const reasonIdSchema = canonicalId<ReasonId>('reason');
export const signalIdSchema = canonicalId<SignalId>('signal');

export const claimIdSchema = z
  .string()
  .max(96)
  .regex(/^claim\.science\.[a-z0-9-]+$/);

export const safeIntegerSchema = z
  .number()
  .int()
  .safe()
  .refine((value) => !Object.is(value, -0), {
    message: 'Negative zero is not allowed.',
  });

export const authoredDecimalSchema = z
  .number()
  .finite()
  .refine((value) => !Object.is(value, -0), {
    message: 'Negative zero is not allowed.',
  });

export const fixedPointUnitSchema = z.enum([
  'ratio',
  'mm',
  'celsius_milli',
  'energy',
  'population_milli',
]);

export const modelUnitSchema = z.enum([...fixedPointUnitSchema.options, 'day', 'probability']);

export const authoredQuantitySchema = z.strictObject({
  value: authoredDecimalSchema,
  unit: modelUnitSchema,
});

export const authoredFixedPointSchema = z.strictObject({
  value: authoredDecimalSchema,
  unit: fixedPointUnitSchema,
});

export function uniqueArray<T extends z.ZodType>(itemSchema: T, minimumItems = 0) {
  return z
    .array(itemSchema)
    .min(minimumItems)
    .superRefine((items, context) => {
      const firstIndexByValue = new Map<unknown, number>();
      for (const [index, item] of items.entries()) {
        const firstIndex = firstIndexByValue.get(item);
        if (firstIndex === undefined) {
          firstIndexByValue.set(item, index);
          continue;
        }
        context.addIssue({
          code: 'custom',
          path: [index],
          message: `Duplicate value; first declared at index ${firstIndex}.`,
        });
      }
    });
}

export type ModelUnit = z.infer<typeof modelUnitSchema>;
export type AuthoredQuantity = z.infer<typeof authoredQuantitySchema>;
export type AuthoredFixedPoint = z.infer<typeof authoredFixedPointSchema>;
