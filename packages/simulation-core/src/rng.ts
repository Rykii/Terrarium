import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { uniformInt } from 'pure-rand/distribution/uniformInt';
import { xoroshiro128plus } from 'pure-rand/generator/xoroshiro128plus';

import { canonicalSerialize } from './canonical.js';
import { SimulationInvariantError } from './errors.js';
import { assertDomainId, assertPurpose, assertSimulationSeed } from './ids.js';
import { assertProbabilityPpm, assertSafeInteger } from './numbers.js';
import {
  PROBABILITY_SCALE_PPM,
  SIMULATION_STAGES,
  type RandomKey,
  type SimulationSeed,
} from './types.js';

const MAX_UINT32 = 0xffff_ffff;

/**
 * A keyed random function. Each draw creates a fresh xoroshiro128plus generator
 * from SHA-256(seed, key); there is no shared or serializable PRNG cursor.
 */
export class DeterministicRng {
  readonly #seed: SimulationSeed;
  readonly #usedKeys = new Set<string>();

  public constructor(seed: SimulationSeed) {
    assertSimulationSeed(seed);
    this.#seed = seed;
  }

  public uint32(key: RandomKey): number {
    return this.integer(key, 0, MAX_UINT32);
  }

  public integer(key: RandomKey, minimum: number, maximum: number): number {
    assertRandomKey(key);
    assertSafeInteger(minimum, 'rng.minimum');
    assertSafeInteger(maximum, 'rng.maximum');
    if (minimum > maximum || BigInt(maximum) - BigInt(minimum) > BigInt(MAX_UINT32)) {
      throw new SimulationInvariantError(
        'NUMBER_INVALID',
        'rng.range',
        'range must be ordered and span no more than 2^32 values',
      );
    }

    this.#claimKey(key);
    return uniformInt(xoroshiro128plus(deriveSubSeed(this.#seed, key)), minimum, maximum);
  }

  public chance(key: RandomKey, probabilityPpm: number): boolean {
    assertProbabilityPpm(probabilityPpm);
    return this.integer(key, 1, PROBABILITY_SCALE_PPM) <= probabilityPpm;
  }

  #claimKey(key: RandomKey): void {
    const fingerprint = canonicalSerialize(key);
    if (this.#usedKeys.has(fingerprint)) {
      throw new SimulationInvariantError(
        'DUPLICATE_RANDOM_KEY',
        'randomKey',
        `key reused in one resolution: ${fingerprint}`,
      );
    }
    this.#usedKeys.add(fingerprint);
  }
}

export function deriveRandomSubSeed(seed: SimulationSeed, key: RandomKey): number {
  assertSimulationSeed(seed);
  assertRandomKey(key);
  return deriveSubSeed(seed, key);
}

function assertRandomKey(key: RandomKey): void {
  assertSafeInteger(key.day, 'randomKey.day', { minimum: 1 });
  if (!SIMULATION_STAGES.includes(key.stage)) {
    throw new SimulationInvariantError(
      'STATE_INVALID',
      'randomKey.stage',
      'must be a known simulation stage',
    );
  }
  assertDomainId(key.ruleId, 'randomKey.ruleId', 'rule');
  assertDomainId(key.subjectId, 'randomKey.subjectId');
  assertPurpose(key.purpose, 'randomKey.purpose');
  assertSafeInteger(key.ordinal, 'randomKey.ordinal', { minimum: 0 });
}

function deriveSubSeed(seed: SimulationSeed, key: RandomKey): number {
  const encoded = encodeLengthPrefixed([
    seed,
    String(key.day),
    key.stage,
    key.ruleId,
    key.subjectId,
    key.purpose,
    String(key.ordinal),
  ]);
  const digest = sha256(encoded);
  const first = digest[0];
  const second = digest[1];
  const third = digest[2];
  const fourth = digest[3];
  if (first === undefined || second === undefined || third === undefined || fourth === undefined) {
    throw new SimulationInvariantError(
      'STATE_INVALID',
      'rng.digest',
      'SHA-256 digest was truncated',
    );
  }
  return ((first << 24) | (second << 16) | (third << 8) | fourth) >>> 0;
}

function encodeLengthPrefixed(parts: readonly string[]): Uint8Array {
  const encodedParts = parts.map((part) => utf8ToBytes(part));
  const byteLength = encodedParts.reduce((sum, bytes) => sum + 4 + bytes.length, 0);
  const result = new Uint8Array(byteLength);
  const view = new DataView(result.buffer);
  let offset = 0;

  for (const bytes of encodedParts) {
    view.setUint32(offset, bytes.length, false);
    offset += 4;
    result.set(bytes, offset);
    offset += bytes.length;
  }

  return result;
}
