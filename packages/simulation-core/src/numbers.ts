import { SimulationInvariantError } from './errors.js';
import {
  FIXED_POINT_SCALE,
  PROBABILITY_SCALE_PPM,
  type FixedPoint,
  type FixedPointUnit,
} from './types.js';

const FIXED_POINT_UNITS = new Set<FixedPointUnit>([
  'ratio',
  'mm',
  'celsius_milli',
  'energy',
  'population_milli',
  'day',
]);

interface IntegerBounds {
  readonly minimum?: number;
  readonly maximum?: number;
}

export function assertSafeInteger(value: number, path: string, bounds: IntegerBounds = {}): void {
  if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
    throw new SimulationInvariantError(
      'NUMBER_INVALID',
      path,
      'must be a safe integer and must not be negative zero',
    );
  }

  if (bounds.minimum !== undefined && value < bounds.minimum) {
    throw new SimulationInvariantError(
      'NUMBER_INVALID',
      path,
      `must be at least ${bounds.minimum}`,
    );
  }

  if (bounds.maximum !== undefined && value > bounds.maximum) {
    throw new SimulationInvariantError('NUMBER_INVALID', path, `must be at most ${bounds.maximum}`);
  }
}

export function assertProbabilityPpm(value: number, path = 'probabilityPpm'): void {
  assertSafeInteger(value, path, { minimum: 0, maximum: PROBABILITY_SCALE_PPM });
}

export function createFixedPoint(value: number, unit: FixedPointUnit): FixedPoint {
  assertSafeInteger(value, 'fixedPoint.value');
  assertFixedPointUnit(unit, 'fixedPoint.unit');
  return Object.freeze({ value, scale: FIXED_POINT_SCALE, unit });
}

export function assertFixedPoint(
  value: FixedPoint,
  path: string,
  expectedUnit?: FixedPointUnit,
): void {
  if (value === null || typeof value !== 'object') {
    throw new SimulationInvariantError('FIXED_POINT_INVALID', path, 'must be an object');
  }

  assertSafeInteger(value.value, `${path}.value`);
  assertFixedPointUnit(value.unit, `${path}.unit`);
  if (value.scale !== FIXED_POINT_SCALE) {
    throw new SimulationInvariantError(
      'FIXED_POINT_INVALID',
      `${path}.scale`,
      `must equal ${FIXED_POINT_SCALE}`,
    );
  }
  if (expectedUnit !== undefined && value.unit !== expectedUnit) {
    throw new SimulationInvariantError(
      'FIXED_POINT_INVALID',
      `${path}.unit`,
      `must equal ${expectedUnit}`,
    );
  }
}

function assertFixedPointUnit(value: FixedPointUnit, path: string): void {
  if (!FIXED_POINT_UNITS.has(value)) {
    throw new SimulationInvariantError(
      'FIXED_POINT_INVALID',
      path,
      'must be a known fixed-point unit',
    );
  }
}

export function compareFixedPoint(left: FixedPoint, right: FixedPoint): number {
  assertSameFixedPointUnit(left, right, 'compareFixedPoint');
  return left.value === right.value ? 0 : left.value < right.value ? -1 : 1;
}

export function addBoundedInteger(
  current: number,
  delta: number,
  minimum: number,
  maximum: number,
  path = 'boundedInteger',
): number {
  assertSafeInteger(current, `${path}.current`);
  assertSafeInteger(delta, `${path}.delta`);
  assertSafeInteger(minimum, `${path}.minimum`);
  assertSafeInteger(maximum, `${path}.maximum`);
  if (minimum > maximum) {
    throw new SimulationInvariantError('NUMBER_INVALID', path, 'minimum must not exceed maximum');
  }

  const result = BigInt(current) + BigInt(delta);
  const bounded =
    result < BigInt(minimum)
      ? BigInt(minimum)
      : result > BigInt(maximum)
        ? BigInt(maximum)
        : result;
  const asNumber = Number(bounded);
  assertSafeInteger(asNumber, `${path}.result`);
  return asNumber;
}

export function applyBoundedIntegerDeltas(
  current: number,
  deltas: readonly number[],
  minimum: number,
  maximum: number,
  path = 'boundedInteger',
): number {
  assertSafeInteger(current, `${path}.current`);
  assertSafeInteger(minimum, `${path}.minimum`);
  assertSafeInteger(maximum, `${path}.maximum`);
  if (minimum > maximum) {
    throw new SimulationInvariantError('NUMBER_INVALID', path, 'minimum must not exceed maximum');
  }

  let result = BigInt(current);
  for (const [index, delta] of deltas.entries()) {
    assertSafeInteger(delta, `${path}.deltas[${index}]`);
    result += BigInt(delta);
  }
  const bounded =
    result < BigInt(minimum)
      ? BigInt(minimum)
      : result > BigInt(maximum)
        ? BigInt(maximum)
        : result;
  const asNumber = Number(bounded);
  assertSafeInteger(asNumber, `${path}.result`);
  return asNumber;
}

export function addFixedPointWithinBounds(
  current: FixedPoint,
  delta: FixedPoint,
  minimum: FixedPoint,
  maximum: FixedPoint,
  path = 'fixedPoint',
): FixedPoint {
  assertSameFixedPointUnit(current, delta, path);
  assertSameFixedPointUnit(current, minimum, path);
  assertSameFixedPointUnit(current, maximum, path);
  return createFixedPoint(
    addBoundedInteger(current.value, delta.value, minimum.value, maximum.value, path),
    current.unit,
  );
}

function assertSameFixedPointUnit(left: FixedPoint, right: FixedPoint, path: string): void {
  assertFixedPoint(left, `${path}.left`);
  assertFixedPoint(right, `${path}.right`);
  if (left.scale !== right.scale || left.unit !== right.unit) {
    throw new SimulationInvariantError(
      'FIXED_POINT_INVALID',
      path,
      'fixed-point operands must have matching scale and unit',
    );
  }
}
