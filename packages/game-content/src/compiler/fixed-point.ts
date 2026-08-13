import type { FixedPoint } from '@terrarium/simulation-core';

import type { AuthoredQuantity, ModelUnit } from '../schemas/index.js';
import type { ContentDiagnostic } from './diagnostics.js';
import type { RuntimeQuantity } from './types.js';

const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i;

function scaledInteger(value: number, scaleDigits: number): number | undefined {
  const match = DECIMAL_PATTERN.exec(String(value));
  if (match === null) return undefined;

  const sign = match[1] === '-' ? -1n : 1n;
  const whole = match[2] ?? '';
  const fraction = match[3] ?? '';
  const exponent = Number(match[4] ?? '0');
  if (!Number.isSafeInteger(exponent)) return undefined;

  let digits = BigInt(`${whole}${fraction}`);
  const shift = exponent - fraction.length + scaleDigits;
  if (shift >= 0) {
    digits *= 10n ** BigInt(shift);
  } else {
    const divisor = 10n ** BigInt(-shift);
    if (digits % divisor !== 0n) return undefined;
    digits /= divisor;
  }

  const result = Number(sign * digits);
  return Number.isSafeInteger(result) && !Object.is(result, -0) ? result : undefined;
}

function scaleForUnit(unit: ModelUnit): 1_000 | 1_000_000 {
  return unit === 'probability' ? 1_000_000 : 1_000;
}

export function compileQuantity(
  quantity: AuthoredQuantity,
  file: string,
  jsonPath: string,
  diagnostics: ContentDiagnostic[],
): RuntimeQuantity | undefined {
  const scale = scaleForUnit(quantity.unit);
  const value = scaledInteger(quantity.value, scale === 1_000 ? 3 : 6);
  if (value === undefined) {
    diagnostics.push({
      code: 'UNIT_INVALID',
      file,
      jsonPath: `${jsonPath}.value`,
      message: `${quantity.value} cannot be represented exactly at scale ${scale}.`,
    });
    return undefined;
  }

  if (quantity.unit === 'probability' && (value < 0 || value > scale)) {
    diagnostics.push({
      code: 'UNIT_INVALID',
      file,
      jsonPath,
      message: 'Probability must be between 0 and 1 inclusive.',
    });
    return undefined;
  }

  return { value, scale, unit: quantity.unit };
}

export function asCoreFixedPoint(quantity: RuntimeQuantity): FixedPoint {
  if (quantity.scale !== 1_000 || quantity.unit === 'day' || quantity.unit === 'probability') {
    throw new Error(`Quantity ${quantity.unit}/${quantity.scale} is not a core FixedPoint.`);
  }
  return { value: quantity.value, scale: 1_000, unit: quantity.unit };
}
