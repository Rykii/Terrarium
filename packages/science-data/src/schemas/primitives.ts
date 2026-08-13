import { z } from 'zod';

export const schemaVersionSchema = z.literal(1);

export const reviewedDateSchema = z.iso.date();

export const nonEmptyStringSchema = z.string().min(1);

export const canonicalIdSchema = z
  .string()
  .max(96)
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/);

export const sourceIdSchema = z
  .string()
  .max(96)
  .regex(/^source\.ref\.[a-z0-9-]+$/);

export const claimIdSchema = z
  .string()
  .max(96)
  .regex(/^claim\.science\.[a-z0-9-]+$/);

export const taxonIdSchema = z
  .string()
  .max(96)
  .regex(/^taxon\.[a-z0-9-]+\.[a-z0-9-]+$/);

export const interactionIdSchema = z
  .string()
  .max(96)
  .regex(/^interaction\.[a-z0-9-]+\.[a-z0-9-]+$/);

export const interactionModelNodeIdSchema = z.union([
  z
    .string()
    .max(96)
    .regex(/^environment\.[a-z0-9-]+\.[a-z0-9-]+$/),
  z
    .string()
    .max(96)
    .regex(/^model\.[a-z0-9-]+\.[a-z0-9-]+$/),
]);

export const scientificConfidenceSchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);

export const playerFactConfidenceSchema = z.enum(['HIGH', 'MEDIUM']);

export const evidenceLevelSchema = z.enum(['SCIENTIFIC_FACT', 'SCIENCE_INFORMED_MODEL']);

export const gateStatusSchema = z.enum(['APPROVED', 'HOLD', 'REJECTED']);

export const playerVisibilitySchema = z.enum([
  'PUBLIC_SPECIES',
  'PUBLIC_FUNCTIONAL_GROUP',
  'RESEARCHER_ONLY',
  'HIDDEN',
]);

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

export type CanonicalId = z.infer<typeof canonicalIdSchema>;
export type SourceId = z.infer<typeof sourceIdSchema>;
export type ClaimId = z.infer<typeof claimIdSchema>;
export type TaxonId = z.infer<typeof taxonIdSchema>;
export type InteractionId = z.infer<typeof interactionIdSchema>;
export type InteractionModelNodeId = z.infer<typeof interactionModelNodeIdSchema>;
export type ScientificConfidence = z.infer<typeof scientificConfidenceSchema>;
export type PlayerFactConfidence = z.infer<typeof playerFactConfidenceSchema>;
export type EvidenceLevel = z.infer<typeof evidenceLevelSchema>;
export type GateStatus = z.infer<typeof gateStatusSchema>;
export type PlayerVisibility = z.infer<typeof playerVisibilitySchema>;
