import { cloneCanonical, deepFreeze, hashCanonical } from './canonical.js';
import { assertSimulationState } from './invariants.js';
import type { LiveSimulationCheckpoint, Sha256Hash, SimulationState } from './types.js';

/**
 * Captures the full state/hash boundary used to atomically commit a live room.
 * No restore, parsing, persistence, version migration, or resume behavior exists.
 */
export function createLiveSimulationCheckpoint(
  state: Readonly<SimulationState>,
): LiveSimulationCheckpoint {
  assertSimulationState(state);
  const checkpointState = deepFreeze(cloneCanonical(state)) as SimulationState;
  return deepFreeze({
    kind: 'LIVE_SIMULATION_CHECKPOINT',
    stateHash: hashCanonical(checkpointState),
    state: checkpointState,
  }) as LiveSimulationCheckpoint;
}

export function hashSimulationState(state: Readonly<SimulationState>): Sha256Hash {
  assertSimulationState(state);
  return hashCanonical(state);
}
