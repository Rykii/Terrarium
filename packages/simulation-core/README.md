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
- `AcceptedIntervention` is the server-to-core boundary after transport, role, phase, and capacity
  checks. It is a sealed union for cell-targeted environment/refuge/exclosure commands,
  group-plus-destination relocation, and targetless no-intervention. Numeric parameters are
  canonically ordered safe integers and must exactly match the compiled definitions.
- `DeterministicRng` provides SHA-256-derived, keyed `xoroshiro128plus` draws. `RandomKey` contains
  `day`, `stage`, `ruleId`, `subjectId`, `purpose`, and `ordinal`.
- Fixed-point and bounded-integer helpers reject non-safe integers, negative zero, unit/scale
  mismatch, `NaN`, and infinity. Model quantities use scale `1000`; probability uses integer ppm.
- `canonicalSerialize`, `hashCanonical`, `hashSimulationState`, and the domain-event helpers provide
  stable serialization and SHA-256 hashes.
- `createLiveSimulationCheckpoint` captures only the full-state/hash boundary needed for an atomic
  live-room commit. There is deliberately no parse, restore, migration, durable save, or resume API.

`RESOLUTION_PIPELINE` exposes the required architecture order. In addition to the original minimal
environment and population progression skeletons, the Vertical Slice implements intervention
application, refuge-derived habitat suitability, deterministic movement, and intervention-effect
expiration. Stage 14 also derives content-driven observer candidates. Feeding, predation, stress,
decomposition, vegetation, and hypothesis evidence evaluation remain explicit no-op processors; no
five-species balance has been introduced.

## Compiled intervention contract

The content compiler must provide `SimulationContent.interventions` with each protocol/content ID
exactly once. The core accepts only these IDs; obsolete `intervention-type.*` values have no alias or
fallback:

- `intervention.environment.irrigate-patch`, `drain-patch`, and `shade-patch` target a cell and use
  sealed `CHANGE_ENVIRONMENT` and/or `CHANGE_POPULATION` effects.
- `intervention.biological.relocate-cluster` targets a group, carries a destination cell in the
  accepted command, and has exactly one `RELOCATE_GROUP` effect.
- `intervention.biological.place-refuge` targets a cell and has exactly one `PLACE_REFUGE` effect
  containing beneficiary content IDs, a fixed-point ratio bonus, and an integer duration.
- `intervention.biological.temporary-exclosure` targets a cell and has exactly one
  `PLACE_EXCLOSURE` effect containing excluded content IDs and an integer duration.
- The environment and biological `no-intervention` definitions have no parameters or effects.

The compiler maps already-compiled quantities into the fixed-point effect fields; the core does not
parse authoring content, localize text, evaluate scripts, or expose a generic buff/effect system.
Definitions, live targets, fixed-point units and bounds, durations, parameter ranges, references,
unique IDs, and canonical ordering are still checked at the core boundary because they directly
protect deterministic execution and state/event hashes.

### Biological timing

An intervention accepted while resolving day `N` applies in stage 1. Relocation therefore changes
the group location before stage 4 movement. A refuge contributes suitability from stage 3 onward;
movement considers only adjacent cells with strictly greater suitability, chooses the greatest score
then the lowest canonical cell ID, and never uses a random cursor. An exclosure blocks excluded
content IDs from entering its cell during movement, including on its placement day.

A duration of `D` is inclusive over resolution days `N` through `N + D - 1`, capped at the final
resolvable observation day. Expiration occurs in stage 12 after the day's movement/ecological
stages. Consequently, `durationDays: 1` is effective during day `N` and is absent from the returned
day `N + 1` state. Expiration emits only stable factual IDs/integers; domain events never contain
display copy.

## Compiled observation contract

`SimulationContent.observations` is required, including when it is empty. Each
`ObservationDefinition` contains only a canonical `observation.*.*` ID, observer role, canonical
`signal.*.*` ID, nonnegative integer cooldown, and a sealed trigger. Presentation text, salience,
claims, socket routing, private reports, and hypothesis evidence remain outside core. The content
compiler maps its runtime template `id` to `observationId` and passes only these execution fields.

Triggers are either `ALWAYS` or a unit-compatible `COMPARE` over these scalars:

- `CONSTANT` contains an already compiled fixed-point value.
- `ENVIRONMENT` reads either `WORLD_AVERAGE` or every cell through `EACH_CELL`.
- `POPULATION` sums every live group with the referenced content ID.
- `DAY` is the post-stage-13 state day encoded at fixed-point scale `1000` with unit `day`.

Stage 14 observes the working state after stage 13: resolving day `N` therefore evaluates `DAY` as
`N + 1`, while finalized candidate events still have `event.day = N`. `WORLD_AVERAGE` sums fixed-point
integers with `BigInt`, divides by the canonical world cell count, and truncates toward zero. An
`EACH_CELL` comparison evaluates cells in canonical cell ID order and adds `cellId` to every matching
candidate. `subjectId` is the first environment or population operand from left to right; `ALWAYS`
and DAY-only comparisons omit it. Stage 14 consumes no RNG draw.

`SimulationState.observationHistory` records only `{ observationId, lastEmittedDay }`. If a template
emits on resolution day `N`, `cooldownDays: C` suppresses days through and including `N + C`; it is
eligible again on `N + C + 1`. Thus cooldown `0` permits every day, while cooldown `1` suppresses the
next resolution day. A per-cell definition that emits multiple candidates updates its history once.
History is part of canonical state/checkpoint hashing and does not depend on server memory.

## Deterministic constraints

The deterministic contract requires all of the following:

1. The seed is exactly 128 bits encoded as 32 lowercase hexadecimal characters.
2. A draw key may be used only once per `DeterministicRng` instance. Duplicate use always throws,
   which includes development and test runs.
3. Every keyed draw constructs a fresh sub-generator. No PRNG cursor exists in simulation state or
   checkpoint data, so inserting an unrelated draw cannot perturb an existing draw.
4. Entity, cell, rule, intervention, observation, parameter, history, and event ordering is based on
   stable ASCII IDs, not object-key or `Map` insertion order.
5. A pipeline stage calculates all deltas from its immutable stage snapshot; only the resolver
   applies those deltas between stages.
6. Persistent model values are fixed-point safe integers. Floating-point state, locale, time,
   timers, frame rate, `Date.now()`, and `Math.random()` are outside the contract.
7. Domain event IDs use `d{day}-s{stageNumber}-n{stageSequence}`. `eventHash` covers every finalized
   field except `eventHash` itself using canonical serialization.

Changing RNG derivation, stage order, canonical ordering, fixed-point semantics, or finalized event
shape is an engine-contract change. The project does not retain compatibility readers or replay old
contracts.
