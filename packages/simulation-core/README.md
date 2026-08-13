# @terrarium/simulation-core

Pure TypeScript deterministic simulation kernel for Terrarium. This package has no React, DOM,
network, content-package, clock, logging, or persistence dependency.

## Public API

- `createSimulation(content, initialWorld, seed)` validates a complete 7×7 `HEX_ODD_R` world,
  derives environment bands, canonicalizes every stable-ID collection, and returns an immutable
  `SimulationState`.
- `resolveDay(state, acceptedInterventions)` runs the frozen 16-stage pipeline and returns a new
  state, finalized domain events, and the Study evaluation. The input is never mutated and any
  invariant failure aborts before a result is published.
- `DeterministicRng` provides SHA-256-derived, keyed `xoroshiro128plus` draws. `RandomKey` contains
  `day`, `stage`, `ruleId`, `subjectId`, `purpose`, and `ordinal`.
- Fixed-point and bounded-integer helpers reject non-safe integers, negative zero, unit/scale
  mismatch, `NaN`, and infinity. Model quantities use scale `1000`; probability uses integer ppm.
- `canonicalSerialize`, `hashCanonical`, `hashSimulationState`, and the domain-event helpers provide
  stable serialization and SHA-256 hashes.
- `createLiveSimulationCheckpoint` captures only the full-state/hash boundary needed for an atomic
  live-room commit. There is deliberately no parse, restore, migration, durable save, or resume API.

`RESOLUTION_PIPELINE` exposes the required architecture order. WP-02 implements only environment
progression, population reproduction/mortality progression, Study evaluation, and event
finalization. Every remaining stage is an explicit no-op processor, preserving the extension point
without introducing unfinished five-species balance rules.

## Deterministic constraints

The deterministic contract requires all of the following:

1. The seed is exactly 128 bits encoded as 32 lowercase hexadecimal characters.
2. A draw key may be used only once per `DeterministicRng` instance. Duplicate use always throws,
   which includes development and test runs.
3. Every keyed draw constructs a fresh sub-generator. No PRNG cursor exists in simulation state or
   checkpoint data, so inserting an unrelated draw cannot perturb an existing draw.
4. Entity, cell, rule, intervention, parameter, and event ordering is based on stable ASCII IDs, not
   object-key or `Map` insertion order.
5. A pipeline stage calculates all deltas from its immutable stage snapshot; only the resolver
   applies those deltas between stages.
6. Persistent model values are fixed-point safe integers. Floating-point state, locale, time,
   timers, frame rate, `Date.now()`, and `Math.random()` are outside the contract.
7. Domain event IDs use `d{day}-s{stageNumber}-n{stageSequence}`. `eventHash` covers every finalized
   field except `eventHash` itself using canonical serialization.

Changing RNG derivation, stage order, canonical ordering, fixed-point semantics, or finalized event
shape is an engine-contract change. The project does not retain compatibility readers or replay old
contracts.
