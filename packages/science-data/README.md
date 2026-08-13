# Terrarium science data

This package is the machine-readable evidence layer for the five-slot vertical slice. It intentionally has no runtime dependency and does not configure the repository toolchain.

## Data contract

- `evidence/sources.json` stores stable URLs, access/review dates and source scope.
- `evidence/claims.json` is the only assertion registry. Downstream records reference claim IDs instead of duplicating unsupported prose.
- `taxonomy`, `geography`, `habitat`, `diet` and `interactions` are separate concerns.
- `schema/types.ts` and `schema/science-data.schema.json` document the local contract.
- Gameplay values live only under `packages/game-content`; scientific data never carries balancing coefficients.

`LOW` claims and claims with `playerFactEligible: false` are research notes, not player facts. A `HOLD + RESEARCHER_ONLY` taxon cannot appear as a named species in game content. The sole `HOLD + PUBLIC_FUNCTIONAL_GROUP` science subject may back `organism.jp-paddy.chironomid-proxy` only for its explicit Study allowlist; authored content omits the `scientificName` field entirely.

## Minimal validation

From the repository root, run:

```bash
node packages/science-data/validate.mjs
```

The validator checks JSON readability, canonical IDs/enums, complete source/claim references, all five candidate-taxon Gates plus the functional-group Gate, the exact Study 01 five-slot manifest and product constants, proxy allowlisting, player-fact leakage, deprecated tokens, and product links into `docs/science`. It deliberately does not make network requests; source freshness is a review workflow recorded by `reviewedAt`.

## Runtime API

The public package entry point exports strict Zod 4 schemas and typed compiler helpers:

- `parseScienceDataStructure(input)` checks authored document shapes and returns schema diagnostics.
- `validateScienceDataForRuntimeCompilation(input)` checks shapes, cross-file references and the recorded Gate policy without throwing for ordinary content errors.
- `validateScienceDataReferences(data)` validates already-parsed documents and returns diagnostics sorted by `file`, `jsonPath`, `code`, referenced ID and message.
- `projectScienceSubjectForPlayer(data, subjectId, policy)` creates a structural player-safe projection. `HOLD + PUBLIC_FUNCTIONAL_GROUP` subjects require both their `proxyPolicy` and a consuming-content allowlist.

Successful machine validation means only that content is structurally compilable under its recorded decision. It does **not** perform, approve or replace the human Science Gate review.
