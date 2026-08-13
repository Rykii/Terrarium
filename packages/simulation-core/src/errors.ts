export type SimulationInvariantCode =
  | 'CANONICAL_VALUE_INVALID'
  | 'DUPLICATE_ID'
  | 'DUPLICATE_RANDOM_KEY'
  | 'FIXED_POINT_INVALID'
  | 'GRID_INVALID'
  | 'ID_INVALID'
  | 'NUMBER_INVALID'
  | 'REFERENCE_MISSING'
  | 'RESOLUTION_COMPLETE'
  | 'STATE_NOT_CANONICAL'
  | 'STATE_INVALID';

export class SimulationInvariantError extends Error {
  public readonly code: SimulationInvariantCode;
  public readonly path: string;

  public constructor(code: SimulationInvariantCode, path: string, message: string) {
    super(`${code} at ${path}: ${message}`);
    this.name = 'SimulationInvariantError';
    this.code = code;
    this.path = path;
  }
}
