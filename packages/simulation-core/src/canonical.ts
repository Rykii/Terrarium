import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { SimulationInvariantError } from './errors.js';
import type { Sha256Hash } from './types.js';

/** Serializes JSON-shaped data with lexicographically sorted object keys. */
export function canonicalSerialize(value: unknown): string {
  return serializeValue(value, '$', new Set<object>());
}

export function hashCanonical(value: unknown): Sha256Hash {
  return bytesToHex(sha256(utf8ToBytes(canonicalSerialize(value))));
}

export function cloneCanonical<T>(value: T): T {
  return JSON.parse(canonicalSerialize(value)) as T;
}

export function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

function serializeValue(value: unknown, path: string, ancestors: Set<object>): string {
  if (value === null) {
    return 'null';
  }

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
        throw invalidCanonicalValue(path, 'numbers must be safe integers and not negative zero');
      }
      return String(value);
    case 'string':
      return JSON.stringify(value);
    case 'object':
      return serializeObject(value, path, ancestors);
    default:
      throw invalidCanonicalValue(path, `unsupported ${typeof value} value`);
  }
}

function serializeObject(value: object, path: string, ancestors: Set<object>): string {
  if (ancestors.has(value)) {
    throw invalidCanonicalValue(path, 'cyclic values are not canonicalizable');
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value
        .map((entry, index) => serializeValue(entry, `${path}[${index}]`, ancestors))
        .join(',')}]`;
    }

    const prototype = Object.getPrototypeOf(value) as object | null;
    if (prototype !== Object.prototype && prototype !== null) {
      throw invalidCanonicalValue(path, 'only arrays and plain objects are canonicalizable');
    }

    const record = value as Readonly<Record<string, unknown>>;
    return `{${Object.keys(record)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${serializeValue(record[key], `${path}.${key}`, ancestors)}`,
      )
      .join(',')}}`;
  } finally {
    ancestors.delete(value);
  }
}

function invalidCanonicalValue(path: string, message: string): SimulationInvariantError {
  return new SimulationInvariantError('CANONICAL_VALUE_INVALID', path, message);
}
