# Terrarium science data

This package is the machine-readable evidence layer for the five-slot vertical slice. It intentionally has no runtime dependency and does not configure the repository toolchain.

## Data contract

- `evidence/sources.json` stores stable URLs, access/review dates and source scope.
- `evidence/claims.json` is the only assertion registry. Downstream records reference claim IDs instead of duplicating unsupported prose.
- `taxonomy`, `geography`, `habitat`, `diet` and `interactions` are separate concerns.
- `schema/types.ts` and `schema/science-data.schema.json` document the local contract.
- Gameplay values live only under `packages/game-content`; scientific data never carries balancing coefficients.

`LOW` claims and claims with `playerFactEligible: false` are research notes, not player facts. A taxon on `HOLD` cannot appear as a named species in game content. A functional proxy may occupy the roster slot only when it has a distinct ID, no scientific name, and an explicit link to the held candidate.

## Minimal validation

From the repository root, run:

```bash
node packages/science-data/validate.mjs
```

The validator checks JSON readability, unique IDs, complete source/claim references, all five Science Gates, layer coverage, exactly five game-content slots, proxy handling for the held chironomid candidate, and the ban on exposing `LOW`, ineligible or model-only claims as player facts. It deliberately does not make network requests; source freshness is a review workflow recorded by `reviewedAt`.
