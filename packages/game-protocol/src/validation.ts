import { z } from 'zod';

const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function findForbiddenKey(
  value: unknown,
  visited = new WeakSet<object>(),
  path: PropertyKey[] = [],
): PropertyKey[] | undefined {
  if (value === null || typeof value !== 'object' || visited.has(value)) {
    return undefined;
  }
  visited.add(value);

  for (const key of Object.keys(value)) {
    if (FORBIDDEN_RECORD_KEYS.has(key)) {
      return [...path, key];
    }
    const nested = findForbiddenKey((value as Record<string, unknown>)[key], visited, [
      ...path,
      key,
    ]);
    if (nested !== undefined) {
      return nested;
    }
  }
  return undefined;
}

/** Rejects prototype-pollution keys before Zod can normalize an object. */
export function withProtocolKeyGuard<TSchema extends z.ZodType>(schema: TSchema) {
  return z
    .unknown()
    .superRefine((value, context) => {
      const path = findForbiddenKey(value);
      if (path !== undefined) {
        context.addIssue({
          code: 'custom',
          message: `Forbidden protocol object key: ${String(path.at(-1))}`,
          path,
        });
      }
    })
    .pipe(schema);
}

export const protocolStringSchema = z.string().min(1).max(512);
export const protocolIdSchema = z.string().min(1).max(96);
export const contentHashSchema = z.string().min(1).max(128);

export const protocolIntegerSchema = z
  .number()
  .int()
  .safe()
  .refine((value) => !Object.is(value, -0), 'Negative zero is not a protocol number');

export const protocolUnsignedIntegerSchema = protocolIntegerSchema.nonnegative();
export const protocolUint32Schema = protocolUnsignedIntegerSchema.max(0xffff_ffff);
export const protocolUint8Schema = protocolUnsignedIntegerSchema.max(0xff);

export const protocolScalarSchema = z.union([
  protocolStringSchema,
  protocolIntegerSchema,
  z.boolean(),
]);

const detailsRecordSchema = z
  .record(z.string().min(1).max(64), protocolScalarSchema)
  .superRefine((details, context) => {
    if (Object.keys(details).length > 16) {
      context.addIssue({
        code: 'custom',
        message: 'Protocol error details may have at most 16 entries',
      });
    }
  });

export const safeDetailsSchema = z
  .unknown()
  .superRefine((details, context) => {
    if (details === null || typeof details !== 'object') {
      return;
    }

    for (const key of Object.keys(details)) {
      if (FORBIDDEN_RECORD_KEYS.has(key)) {
        context.addIssue({
          code: 'custom',
          message: `Protocol error detail key is forbidden: ${key}`,
          path: [key],
        });
      }
    }
  })
  .pipe(detailsRecordSchema)
  .readonly();
