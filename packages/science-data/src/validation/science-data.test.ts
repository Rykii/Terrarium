/// <reference types="node" />

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { scienceDataDocumentsSchema, type ScienceDataDocuments } from '../schemas/index.js';
import {
  compareScienceDataDiagnostics,
  parseScienceDataStructure,
  projectScienceSubjectForPlayer,
  validateScienceDataForRuntimeCompilation,
  validateScienceDataReferences,
  type ScienceDataDiagnosticCode,
} from './index.js';

const HELD_CANDIDATE_ID = 'taxon.jp.chironomus-kiiensis';
const FUNCTIONAL_GROUP_ID = 'taxon.jp-paddy.chironomid-guild';

function readJson(relativeUrl: string): unknown {
  return JSON.parse(readFileSync(new URL(relativeUrl, import.meta.url), 'utf8')) as unknown;
}

function loadPhaseZeroDocuments(): ScienceDataDocuments {
  return scienceDataDocumentsSchema.parse({
    sources: readJson('../../evidence/sources.json'),
    claims: readJson('../../evidence/claims.json'),
    taxonomy: readJson('../../taxonomy/taxa.json'),
    geography: readJson('../../geography/geography.json'),
    habitat: readJson('../../habitat/habitats.json'),
    diet: readJson('../../diet/diet.json'),
    interactions: readJson('../../interactions/interactions.json'),
  });
}

function fixture(): ScienceDataDocuments {
  return structuredClone(loadPhaseZeroDocuments());
}

function expectDiagnosticCode(
  diagnostics: readonly { readonly code: ScienceDataDiagnosticCode }[],
  code: ScienceDataDiagnosticCode,
): void {
  expect(diagnostics.some((diagnostic) => diagnostic.code === code)).toBe(true);
}

describe('Phase 0 runtime science-data validation', () => {
  it('accepts the existing Phase 0 authored JSON without claiming human Gate approval', () => {
    const result = validateScienceDataForRuntimeCompilation(loadPhaseZeroDocuments());

    expect(result).toMatchObject({
      machineValid: true,
      validationScope: 'SCHEMA_REFERENCES_AND_RECORDED_GATE_POLICY',
      diagnostics: [],
    });
    expect(result).not.toHaveProperty('scienceGateApproved');
  });

  it.each([
    {
      name: 'missing source reference',
      mutate(data: ScienceDataDocuments) {
        data.claims.claims[0]!.sourceIds[0] = 'source.ref.does-not-exist';
      },
      code: 'REFERENCE_MISSING' as const,
    },
    {
      name: 'missing taxonomy reference',
      mutate(data: ScienceDataDocuments) {
        data.geography.records[0]!.taxonId = 'taxon.jp.missing-species';
      },
      code: 'REFERENCE_MISSING' as const,
    },
    {
      name: 'missing claim reference',
      mutate(data: ScienceDataDocuments) {
        data.diet.records[0]!.claimIds[0] = 'claim.science.does-not-exist';
      },
      code: 'REFERENCE_MISSING' as const,
    },
  ])('$name', ({ mutate, code }) => {
    const data = fixture();
    mutate(data);

    expectDiagnosticCode(validateScienceDataReferences(data), code);
  });

  it.each([
    {
      name: 'unknown source field',
      mutate(data: ScienceDataDocuments) {
        Object.assign(data.sources.sources[0]!, { legacyStatus: ['P', 'ASS'].join('') });
      },
    },
    {
      name: 'legacy Gate enum',
      mutate(data: ScienceDataDocuments) {
        Object.assign(data.taxonomy.taxa[0]!.scienceGate, { gateStatus: ['P', 'ASS'].join('') });
      },
    },
    {
      name: 'legacy underscore ID',
      mutate(data: ScienceDataDocuments) {
        Object.assign(data.taxonomy.taxa[0]!, {
          id: ['species', 'oryza_sativa', 'legacy'].join('.'),
        });
      },
    },
    {
      name: 'non-finite authored number',
      mutate(data: ScienceDataDocuments) {
        data.sources.sources[0]!.year = Number.POSITIVE_INFINITY;
      },
    },
  ])('strict schema rejects $name', ({ mutate }) => {
    const data = fixture();
    mutate(data);

    const result = parseScienceDataStructure(data);

    expect(result.schemaValid).toBe(false);
    expectDiagnosticCode(result.diagnostics, 'SCHEMA_INVALID');
  });

  it.each([
    {
      name: 'APPROVED with a held review step',
      mutate(data: ScienceDataDocuments) {
        data.taxonomy.taxa[0]!.scienceGate.taxonomy = 'HOLD';
      },
      code: 'GATE_NOT_APPROVED' as const,
    },
    {
      name: 'HOLD species exposed as PUBLIC_SPECIES',
      mutate(data: ScienceDataDocuments) {
        data.taxonomy.taxa[2]!.scienceGate.playerVisibility = 'PUBLIC_SPECIES';
      },
      code: 'PLAYER_VISIBILITY_VIOLATION' as const,
    },
    {
      name: 'REJECTED subject exposed publicly',
      mutate(data: ScienceDataDocuments) {
        const gate = data.taxonomy.taxa[0]!.scienceGate;
        gate.gateStatus = 'REJECTED';
        gate.taxonomy = 'REJECTED';
      },
      code: 'PLAYER_VISIBILITY_VIOLATION' as const,
    },
    {
      name: 'HOLD functional group without proxy policy',
      mutate(data: ScienceDataDocuments) {
        delete data.taxonomy.functionalGroups[0]!.scienceGate.proxyPolicy;
      },
      code: 'HOLD_PROXY_POLICY_MISSING' as const,
    },
  ])('recorded Gate policy rejects $name', ({ mutate, code }) => {
    const data = fixture();
    mutate(data);

    expectDiagnosticCode(validateScienceDataReferences(data), code);
  });

  it('rejects LOW or model claims marked as player facts', () => {
    const lowData = fixture();
    const approvedClaimId = lowData.taxonomy.taxa[0]!.scienceGate.approvedClaimIds[0]!;
    const approvedClaim = lowData.claims.claims.find((claim) => claim.id === approvedClaimId)!;
    approvedClaim.confidence = 'LOW';

    const modelData = fixture();
    const modelClaim = modelData.claims.claims.find(
      (claim) => claim.evidenceLevel === 'SCIENCE_INFORMED_MODEL',
    )!;
    modelClaim.playerFactEligible = true;

    expectDiagnosticCode(validateScienceDataReferences(lowData), 'LOW_CONFIDENCE_PUBLIC_CLAIM');
    expectDiagnosticCode(validateScienceDataReferences(modelData), 'PLAYER_VISIBILITY_VIOLATION');
  });

  it('keeps the C. kiiensis candidate HOLD + RESEARCHER_ONLY and non-projectable', () => {
    const data = fixture();
    const candidate = data.taxonomy.taxa.find((taxon) => taxon.id === HELD_CANDIDATE_ID)!;

    expect(candidate.scienceGate).toMatchObject({
      gateStatus: 'HOLD',
      playerVisibility: 'RESEARCHER_ONLY',
    });
    const result = projectScienceSubjectForPlayer(data, HELD_CANDIDATE_ID, {
      allowedHoldFunctionalGroupIds: [FUNCTIONAL_GROUP_ID],
    });
    expect(result.eligible).toBe(false);
    expectDiagnosticCode(result.diagnostics, 'PLAYER_VISIBILITY_VIOLATION');
  });

  it('requires the consuming content allowlist for a HOLD functional-group proxy', () => {
    const result = projectScienceSubjectForPlayer(fixture(), FUNCTIONAL_GROUP_ID, {
      allowedHoldFunctionalGroupIds: [],
    });

    expect(result.eligible).toBe(false);
    expectDiagnosticCode(result.diagnostics, 'PLAYER_VISIBILITY_VIOLATION');
  });

  it('refuses to project a HOLD proxy with incomplete prohibited-presentation policy', () => {
    const data = fixture();
    data.taxonomy.functionalGroups[0]!.scienceGate.proxyPolicy!.prohibitedPresentation = [
      'SCIENTIFIC_NAME',
      'SPECIES_LEVEL_FACT',
    ];

    const result = projectScienceSubjectForPlayer(data, FUNCTIONAL_GROUP_ID, {
      allowedHoldFunctionalGroupIds: [FUNCTIONAL_GROUP_ID],
    });

    expect(result.eligible).toBe(false);
    expectDiagnosticCode(result.diagnostics, 'HOLD_PROXY_POLICY_MISSING');
  });

  it('structurally projects only allowlisted HIGH/MEDIUM facts for the HOLD proxy', () => {
    const data = fixture();
    const candidate = data.taxonomy.taxa.find((taxon) => taxon.id === HELD_CANDIDATE_ID)!;
    const result = projectScienceSubjectForPlayer(data, FUNCTIONAL_GROUP_ID, {
      allowedHoldFunctionalGroupIds: [FUNCTIONAL_GROUP_ID],
    });
    if (!result.eligible)
      throw new Error('Expected the Phase 0 functional-group proxy to project.');

    const encoded = JSON.stringify(result.projection);
    expect(result.projection.rank).toBe('functional_group');
    expect(result.projection).not.toHaveProperty('scientificName');
    expect(result.projection).not.toHaveProperty('internalLabel');
    expect(result.projection).not.toHaveProperty('blockedClaimIds');
    expect(encoded).not.toContain(candidate.acceptedScientificName);
    expect(encoded).not.toContain(HELD_CANDIDATE_ID);
    expect(encoded).not.toContain(FUNCTIONAL_GROUP_ID);
    expect(encoded).not.toContain('GAMEPLAY_ONLY');
    expect(encoded).not.toContain('SCIENCE_INFORMED_MODEL');
    expect(
      result.projection.facts.every((fact) => ['HIGH', 'MEDIUM'].includes(fact.confidence)),
    ).toBe(true);
  });

  it('projects an APPROVED PUBLIC_SPECIES name and eligible facts only', () => {
    const data = fixture();
    const rice = data.taxonomy.taxa[0]!;
    const result = projectScienceSubjectForPlayer(data, rice.id, {
      allowedHoldFunctionalGroupIds: [],
    });
    if (!result.eligible) throw new Error('Expected approved rice science to project.');

    expect(result.projection).toMatchObject({
      rank: 'species',
      scientificName: rice.acceptedScientificName,
    });
    expect(
      result.projection.facts.every((fact) => ['HIGH', 'MEDIUM'].includes(fact.confidence)),
    ).toBe(true);
  });

  it('returns deterministic diagnostics sorted by file, jsonPath and code', () => {
    const data = fixture();
    data.claims.claims[0]!.sourceIds[0] = 'source.ref.missing-claim-source';
    data.habitat.habitats[0]!.claimIds[0] = 'claim.science.missing-habitat-claim';
    data.taxonomy.taxa[0]!.sourceIds[0] = 'source.ref.missing-taxon-source';

    const first = validateScienceDataReferences(data);
    const second = validateScienceDataReferences(structuredClone(data));

    expect(first).toEqual(second);
    expect(first).toEqual([...first].sort(compareScienceDataDiagnostics));
    expect(first.map(({ file, jsonPath, code }) => `${file}|${jsonPath}|${code}`)).toEqual([
      'packages/science-data/evidence/claims.json|$.claims[0].sourceIds[0]|REFERENCE_MISSING',
      'packages/science-data/habitat/habitats.json|$.habitats[0].claimIds[0]|REFERENCE_MISSING',
      'packages/science-data/taxonomy/taxa.json|$.taxa[0].sourceIds[0]|REFERENCE_MISSING',
    ]);
  });
});
