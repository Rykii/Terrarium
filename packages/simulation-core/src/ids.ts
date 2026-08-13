import { SimulationInvariantError } from './errors.js';
import type { Sha256Hash, SimulationSeed } from './types.js';

const DOMAIN_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*){2,}$/;
const STABLE_TOKEN_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const PURPOSE_PATTERN = /^[a-z][a-z0-9._-]*$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const SEED_PATTERN = /^[a-f0-9]{32}$/;

export function assertDomainId(value: string, path: string, prefix?: string): void {
  if (
    value.length > 96 ||
    !DOMAIN_ID_PATTERN.test(value) ||
    (prefix !== undefined && !value.startsWith(`${prefix}.`))
  ) {
    const prefixRequirement = prefix === undefined ? '' : ` with prefix ${prefix}.`;
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      `must be a lowercase ASCII domain ID${prefixRequirement}`,
    );
  }
}

export function assertStableToken(value: string, path: string): void {
  if (!STABLE_TOKEN_PATTERN.test(value)) {
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      'must be an uppercase ASCII stable token',
    );
  }
}

export function assertPurpose(value: string, path: string): void {
  if (value.length === 0 || value.length > 96 || !PURPOSE_PATTERN.test(value)) {
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      'must be a lowercase ASCII purpose token',
    );
  }
}

export function assertSimulationSeed(value: SimulationSeed, path = 'seed'): void {
  if (!SEED_PATTERN.test(value)) {
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      'must be a lowercase 128-bit hexadecimal seed',
    );
  }
}

export function assertSha256Hash(value: Sha256Hash, path: string): void {
  if (!SHA256_PATTERN.test(value)) {
    throw new SimulationInvariantError(
      'ID_INVALID',
      path,
      'must be a lowercase SHA-256 hexadecimal hash',
    );
  }
}

export function canonicalStringCompare(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}

export function assertUniqueStrings(values: readonly string[], path: string): void {
  const seen = new Set<string>();
  for (const [index, value] of values.entries()) {
    if (seen.has(value)) {
      throw new SimulationInvariantError(
        'DUPLICATE_ID',
        `${path}[${index}]`,
        `duplicate value ${value}`,
      );
    }
    seen.add(value);
  }
}

export function assertCanonicalStringOrder(values: readonly string[], path: string): void {
  for (let index = 1; index < values.length; index += 1) {
    const previous = values[index - 1];
    const current = values[index];
    if (
      previous === undefined ||
      current === undefined ||
      canonicalStringCompare(previous, current) >= 0
    ) {
      throw new SimulationInvariantError(
        'STATE_NOT_CANONICAL',
        `${path}[${index}]`,
        'values must be unique and sorted by ascending stable ID',
      );
    }
  }
}
