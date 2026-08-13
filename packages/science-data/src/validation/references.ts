import type {
  EvidenceClaim,
  GateStatus,
  PlayerVisibility,
  ScienceDataDocuments,
  ScienceSubject,
} from '../schemas/index.js';
import {
  scienceDataFilePaths,
  sortScienceDataDiagnostics,
  type ScienceDataDiagnostic,
} from './diagnostics.js';

const HELD_CHIRONOMID_CANDIDATE_ID = 'taxon.jp.chironomus-kiiensis';
const CHIRONOMID_FUNCTIONAL_GROUP_ID = 'taxon.jp-paddy.chironomid-guild';
const REQUIRED_PROXY_PROHIBITIONS = [
  'LOW_CONFIDENCE_FACT',
  'SCIENTIFIC_NAME',
  'SPECIES_LEVEL_FACT',
] as const;
const GATE_STEPS = [
  'taxonomy',
  'geography',
  'habitat',
  'dietInteraction',
  'gameplayAbstraction',
] as const;
const ALLOWED_VISIBILITIES: Readonly<Record<GateStatus, readonly PlayerVisibility[]>> = {
  APPROVED: ['PUBLIC_SPECIES', 'PUBLIC_FUNCTIONAL_GROUP', 'RESEARCHER_ONLY'],
  HOLD: ['PUBLIC_FUNCTIONAL_GROUP', 'RESEARCHER_ONLY', 'HIDDEN'],
  REJECTED: ['RESEARCHER_ONLY', 'HIDDEN'],
};

interface LocatedSubject {
  readonly subject: ScienceSubject;
  readonly jsonPath: string;
}

function addMissingReferences(
  diagnostics: ScienceDataDiagnostic[],
  ids: readonly string[],
  knownIds: ReadonlySet<string>,
  file: string,
  jsonPath: string,
  label: string,
): void {
  ids.forEach((id, index) => {
    if (!knownIds.has(id)) {
      diagnostics.push({
        code: 'REFERENCE_MISSING',
        file,
        jsonPath: `${jsonPath}[${index}]`,
        referencedId: id,
        message: `${label} references missing ID ${id}.`,
      });
    }
  });
}

function addDuplicateIds<T extends { readonly id: string }>(
  diagnostics: ScienceDataDiagnostic[],
  records: readonly T[],
  file: string,
  jsonPath: string,
  label: string,
): Map<string, T> {
  const recordsById = new Map<string, T>();

  records.forEach((record, index) => {
    if (recordsById.has(record.id)) {
      diagnostics.push({
        code: 'DUPLICATE_ID',
        file,
        jsonPath: `${jsonPath}[${index}].id`,
        referencedId: record.id,
        message: `Duplicate ${label} ID ${record.id}.`,
      });
      return;
    }
    recordsById.set(record.id, record);
  });

  return recordsById;
}

function validateClaimReferenceOwnership(
  diagnostics: ScienceDataDiagnostic[],
  claimIds: readonly string[],
  claimsById: ReadonlyMap<string, EvidenceClaim>,
  allowedSubjectIds: ReadonlySet<string>,
  file: string,
  jsonPath: string,
  label: string,
): void {
  claimIds.forEach((claimId, index) => {
    const claim = claimsById.get(claimId);
    if (claim !== undefined && !allowedSubjectIds.has(claim.subjectId)) {
      diagnostics.push({
        code: 'REFERENCE_KIND_MISMATCH',
        file,
        jsonPath: `${jsonPath}[${index}]`,
        referencedId: claimId,
        message: `${label} references claim ${claimId} owned by unrelated subject ${claim.subjectId}.`,
      });
    }
  });
}

function validateGateStatusPolicy(
  diagnostics: ScienceDataDiagnostic[],
  subject: ScienceSubject,
  jsonPath: string,
): void {
  const gate = subject.scienceGate;
  const gatePath = `${jsonPath}.scienceGate`;
  const stepStatuses = GATE_STEPS.map((step) => gate[step]);

  if (!ALLOWED_VISIBILITIES[gate.gateStatus].includes(gate.playerVisibility)) {
    diagnostics.push({
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.playerVisibility`,
      message: `${gate.gateStatus} cannot use ${gate.playerVisibility}.`,
    });
  }

  if (stepStatuses.includes('REJECTED') && gate.gateStatus !== 'REJECTED') {
    diagnostics.push({
      code: 'GATE_NOT_APPROVED',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.gateStatus`,
      message: 'A rejected review step requires an overall REJECTED Gate.',
    });
  }

  if (gate.gateStatus === 'REJECTED' && !stepStatuses.includes('REJECTED')) {
    diagnostics.push({
      code: 'GATE_NOT_APPROVED',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.gateStatus`,
      message: 'An overall REJECTED Gate requires at least one rejected review step.',
    });
  }

  if (gate.gateStatus === 'APPROVED' && stepStatuses.some((status) => status !== 'APPROVED')) {
    diagnostics.push({
      code: 'GATE_NOT_APPROVED',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.gateStatus`,
      message: 'An APPROVED Gate requires every review step to be APPROVED.',
    });
  }

  if (
    gate.gateStatus === 'HOLD' &&
    (stepStatuses.includes('REJECTED') || !stepStatuses.includes('HOLD'))
  ) {
    diagnostics.push({
      code: 'GATE_NOT_APPROVED',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.gateStatus`,
      message: 'A HOLD Gate requires at least one HOLD review step and no rejected step.',
    });
  }

  if (
    gate.playerVisibility === 'PUBLIC_SPECIES' &&
    (subject.rank !== 'species' || gate.gateStatus !== 'APPROVED')
  ) {
    diagnostics.push({
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.playerVisibility`,
      message: 'PUBLIC_SPECIES requires an APPROVED species subject.',
    });
  }

  if (gate.playerVisibility === 'PUBLIC_FUNCTIONAL_GROUP' && subject.rank !== 'functional_group') {
    diagnostics.push({
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${gatePath}.playerVisibility`,
      message: 'PUBLIC_FUNCTIONAL_GROUP requires a functional-group subject.',
    });
  }

  if (gate.gateStatus === 'HOLD' && gate.playerVisibility === 'PUBLIC_FUNCTIONAL_GROUP') {
    if (gate.proxyPolicy?.allowedUse !== 'FUNCTIONAL_GROUP_PROXY_ONLY') {
      diagnostics.push({
        code: 'HOLD_PROXY_POLICY_MISSING',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${gatePath}.proxyPolicy`,
        message: 'A public HOLD functional group requires FUNCTIONAL_GROUP_PROXY_ONLY policy.',
      });
      return;
    }

    for (const prohibition of REQUIRED_PROXY_PROHIBITIONS) {
      if (!gate.proxyPolicy.prohibitedPresentation.includes(prohibition)) {
        diagnostics.push({
          code: 'PLAYER_VISIBILITY_VIOLATION',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${gatePath}.proxyPolicy.prohibitedPresentation`,
          referencedId: prohibition,
          message: `HOLD proxy policy must prohibit ${prohibition}.`,
        });
      }
    }
  }
}

function validateGateClaimPolicy(
  diagnostics: ScienceDataDiagnostic[],
  subject: ScienceSubject,
  claimsById: ReadonlyMap<string, EvidenceClaim>,
  jsonPath: string,
): void {
  const gate = subject.scienceGate;
  const gatePath = `${jsonPath}.scienceGate`;
  const blockedClaimIds = new Set(gate.blockedClaimIds);

  gate.approvedClaimIds.forEach((claimId, index) => {
    if (blockedClaimIds.has(claimId)) {
      diagnostics.push({
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${gatePath}.approvedClaimIds[${index}]`,
        referencedId: claimId,
        message: `Claim ${claimId} cannot be both approved and blocked.`,
      });
    }

    const claim = claimsById.get(claimId);
    if (claim === undefined) return;

    if (claim.subjectId !== subject.id) {
      diagnostics.push({
        code: 'REFERENCE_KIND_MISMATCH',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${gatePath}.approvedClaimIds[${index}]`,
        referencedId: claimId,
        message: `Gate for ${subject.id} cannot approve claim owned by ${claim.subjectId}.`,
      });
    }

    if (claim.confidence === 'LOW') {
      diagnostics.push({
        code: 'LOW_CONFIDENCE_PUBLIC_CLAIM',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${gatePath}.approvedClaimIds[${index}]`,
        referencedId: claimId,
        message: `Gate cannot approve LOW-confidence claim ${claimId} for player facts.`,
      });
    } else if (!claim.playerFactEligible || claim.evidenceLevel !== 'SCIENTIFIC_FACT') {
      diagnostics.push({
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${gatePath}.approvedClaimIds[${index}]`,
        referencedId: claimId,
        message: `Gate cannot approve non-player scientific fact ${claimId}.`,
      });
    }
  });

  gate.blockedClaimIds.forEach((claimId, index) => {
    const claim = claimsById.get(claimId);
    if (claim !== undefined && claim.subjectId !== subject.id) {
      diagnostics.push({
        code: 'REFERENCE_KIND_MISMATCH',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${gatePath}.blockedClaimIds[${index}]`,
        referencedId: claimId,
        message: `Gate for ${subject.id} cannot block claim owned by ${claim.subjectId}.`,
      });
    }
  });
}

function validatePhaseZeroChironomidBoundary(
  diagnostics: ScienceDataDiagnostic[],
  subjectsById: ReadonlyMap<string, LocatedSubject>,
): void {
  const candidate = subjectsById.get(HELD_CHIRONOMID_CANDIDATE_ID);
  if (candidate === undefined) {
    diagnostics.push({
      code: 'REFERENCE_MISSING',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: '$.taxa',
      referencedId: HELD_CHIRONOMID_CANDIDATE_ID,
      message: 'Phase 0 must retain the reviewed chironomid candidate as a separate subject.',
    });
  } else if (
    candidate.subject.rank !== 'species' ||
    candidate.subject.scienceGate.gateStatus !== 'HOLD' ||
    candidate.subject.scienceGate.playerVisibility !== 'RESEARCHER_ONLY'
  ) {
    diagnostics.push({
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${candidate.jsonPath}.scienceGate`,
      referencedId: HELD_CHIRONOMID_CANDIDATE_ID,
      message: 'The chironomid species candidate must remain HOLD + RESEARCHER_ONLY.',
    });
  }

  const functionalGroup = subjectsById.get(CHIRONOMID_FUNCTIONAL_GROUP_ID);
  if (functionalGroup === undefined) {
    diagnostics.push({
      code: 'REFERENCE_MISSING',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: '$.functionalGroups',
      referencedId: CHIRONOMID_FUNCTIONAL_GROUP_ID,
      message:
        'Phase 0 must expose the chironomid proxy through a separate functional-group subject.',
    });
  } else if (
    functionalGroup.subject.rank !== 'functional_group' ||
    functionalGroup.subject.scienceGate.gateStatus !== 'HOLD' ||
    functionalGroup.subject.scienceGate.playerVisibility !== 'PUBLIC_FUNCTIONAL_GROUP'
  ) {
    diagnostics.push({
      code: 'PLAYER_VISIBILITY_VIOLATION',
      file: scienceDataFilePaths.taxonomy,
      jsonPath: `${functionalGroup.jsonPath}.scienceGate`,
      referencedId: CHIRONOMID_FUNCTIONAL_GROUP_ID,
      message: 'The chironomid proxy subject must remain HOLD + PUBLIC_FUNCTIONAL_GROUP.',
    });
  }
}

function validateSubjectGate(
  diagnostics: ScienceDataDiagnostic[],
  subject: ScienceSubject,
  jsonPath: string,
  sourceIds: ReadonlySet<string>,
  claimsById: ReadonlyMap<string, EvidenceClaim>,
  claimsBySubjectId: ReadonlyMap<string, readonly EvidenceClaim[]>,
  speciesIds: ReadonlySet<string>,
): void {
  const claimIds = new Set(claimsById.keys());

  addMissingReferences(
    diagnostics,
    subject.sourceIds,
    sourceIds,
    scienceDataFilePaths.taxonomy,
    `${jsonPath}.sourceIds`,
    subject.id,
  );
  addMissingReferences(
    diagnostics,
    subject.claimIds,
    claimIds,
    scienceDataFilePaths.taxonomy,
    `${jsonPath}.claimIds`,
    subject.id,
  );
  addMissingReferences(
    diagnostics,
    subject.scienceGate.approvedClaimIds,
    claimIds,
    scienceDataFilePaths.taxonomy,
    `${jsonPath}.scienceGate.approvedClaimIds`,
    `${subject.id} Gate`,
  );
  addMissingReferences(
    diagnostics,
    subject.scienceGate.blockedClaimIds,
    claimIds,
    scienceDataFilePaths.taxonomy,
    `${jsonPath}.scienceGate.blockedClaimIds`,
    `${subject.id} Gate`,
  );

  const declaredClaimIds = new Set(subject.claimIds);
  for (const claim of claimsBySubjectId.get(subject.id) ?? []) {
    if (!declaredClaimIds.has(claim.id)) {
      diagnostics.push({
        code: 'REFERENCE_MISSING',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `${jsonPath}.claimIds`,
        referencedId: claim.id,
        message: `${subject.id} must declare every claim owned by that subject.`,
      });
    }
  }

  validateClaimReferenceOwnership(
    diagnostics,
    subject.claimIds,
    claimsById,
    new Set([subject.id]),
    scienceDataFilePaths.taxonomy,
    `${jsonPath}.claimIds`,
    subject.id,
  );

  if (subject.rank === 'functional_group') {
    subject.memberTaxonIds.forEach((memberId, index) => {
      if (!speciesIds.has(memberId)) {
        diagnostics.push({
          code: 'REFERENCE_MISSING',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${jsonPath}.memberTaxonIds[${index}]`,
          referencedId: memberId,
          message: `Functional-group member ${memberId} is not a known species taxon.`,
        });
      }
    });
  }

  validateGateStatusPolicy(diagnostics, subject, jsonPath);
  validateGateClaimPolicy(diagnostics, subject, claimsById, jsonPath);
}

/** Validates typed cross-file references and recorded Gate policy without throwing content errors. */
export function validateScienceDataReferences(
  data: ScienceDataDocuments,
): readonly ScienceDataDiagnostic[] {
  const diagnostics: ScienceDataDiagnostic[] = [];
  const sourcesById = addDuplicateIds(
    diagnostics,
    data.sources.sources,
    scienceDataFilePaths.sources,
    '$.sources',
    'source',
  );
  const claimsById = addDuplicateIds(
    diagnostics,
    data.claims.claims,
    scienceDataFilePaths.claims,
    '$.claims',
    'claim',
  );
  const speciesById = addDuplicateIds(
    diagnostics,
    data.taxonomy.taxa,
    scienceDataFilePaths.taxonomy,
    '$.taxa',
    'species taxon',
  );
  const groupsById = addDuplicateIds(
    diagnostics,
    data.taxonomy.functionalGroups,
    scienceDataFilePaths.taxonomy,
    '$.functionalGroups',
    'functional-group taxon',
  );
  const modelNodesById = addDuplicateIds(
    diagnostics,
    data.interactions.modelNodes,
    scienceDataFilePaths.interactions,
    '$.modelNodes',
    'interaction model node',
  );
  addDuplicateIds(
    diagnostics,
    data.interactions.interactions,
    scienceDataFilePaths.interactions,
    '$.interactions',
    'interaction',
  );

  const subjectsById = new Map<string, LocatedSubject>();
  data.taxonomy.taxa.forEach((subject, index) => {
    subjectsById.set(subject.id, { subject, jsonPath: `$.taxa[${index}]` });
  });
  data.taxonomy.functionalGroups.forEach((subject, index) => {
    if (subjectsById.has(subject.id)) {
      diagnostics.push({
        code: 'DUPLICATE_ID',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: `$.functionalGroups[${index}].id`,
        referencedId: subject.id,
        message: `Science subject ID ${subject.id} is used by both taxonomy kinds.`,
      });
    } else {
      subjectsById.set(subject.id, { subject, jsonPath: `$.functionalGroups[${index}]` });
    }
  });

  const claimsBySubjectId = new Map<string, EvidenceClaim[]>();
  data.claims.claims.forEach((claim, claimIndex) => {
    const subjectClaims = claimsBySubjectId.get(claim.subjectId) ?? [];
    subjectClaims.push(claim);
    claimsBySubjectId.set(claim.subjectId, subjectClaims);

    if (!subjectsById.has(claim.subjectId)) {
      diagnostics.push({
        code: 'REFERENCE_MISSING',
        file: scienceDataFilePaths.claims,
        jsonPath: `$.claims[${claimIndex}].subjectId`,
        referencedId: claim.subjectId,
        message: `Claim ${claim.id} references missing science subject ${claim.subjectId}.`,
      });
    }
    addMissingReferences(
      diagnostics,
      claim.sourceIds,
      new Set(sourcesById.keys()),
      scienceDataFilePaths.claims,
      `$.claims[${claimIndex}].sourceIds`,
      `Claim ${claim.id}`,
    );

    if (claim.playerFactEligible && claim.confidence === 'LOW') {
      diagnostics.push({
        code: 'LOW_CONFIDENCE_PUBLIC_CLAIM',
        file: scienceDataFilePaths.claims,
        jsonPath: `$.claims[${claimIndex}].playerFactEligible`,
        referencedId: claim.id,
        message: `LOW-confidence claim ${claim.id} cannot be player-fact eligible.`,
      });
    } else if (claim.playerFactEligible && claim.evidenceLevel !== 'SCIENTIFIC_FACT') {
      diagnostics.push({
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: scienceDataFilePaths.claims,
        jsonPath: `$.claims[${claimIndex}].playerFactEligible`,
        referencedId: claim.id,
        message: `Science-informed model claim ${claim.id} cannot be player-fact eligible.`,
      });
    }
  });

  const sourceIds = new Set(sourcesById.keys());
  const speciesIds = new Set(speciesById.keys());
  data.taxonomy.taxa.forEach((subject, index) => {
    validateSubjectGate(
      diagnostics,
      subject,
      `$.taxa[${index}]`,
      sourceIds,
      claimsById,
      claimsBySubjectId,
      speciesIds,
    );
  });
  data.taxonomy.functionalGroups.forEach((subject, index) => {
    validateSubjectGate(
      diagnostics,
      subject,
      `$.functionalGroups[${index}]`,
      sourceIds,
      claimsById,
      claimsBySubjectId,
      speciesIds,
    );
  });

  const claimIds = new Set(claimsById.keys());
  data.geography.records.forEach((record, index) => {
    if (!speciesById.has(record.taxonId)) {
      diagnostics.push({
        code: groupsById.has(record.taxonId) ? 'REFERENCE_KIND_MISMATCH' : 'REFERENCE_MISSING',
        file: scienceDataFilePaths.geography,
        jsonPath: `$.records[${index}].taxonId`,
        referencedId: record.taxonId,
        message: `Geography record requires a known species taxon ${record.taxonId}.`,
      });
    }
    addMissingReferences(
      diagnostics,
      record.claimIds,
      claimIds,
      scienceDataFilePaths.geography,
      `$.records[${index}].claimIds`,
      `Geography record ${record.taxonId}`,
    );
    validateClaimReferenceOwnership(
      diagnostics,
      record.claimIds,
      claimsById,
      new Set([record.taxonId]),
      scienceDataFilePaths.geography,
      `$.records[${index}].claimIds`,
      `Geography record ${record.taxonId}`,
    );
  });

  data.habitat.habitats.forEach((record, index) => {
    const subjectId = 'taxonId' in record ? record.taxonId : record.functionalGroupId;
    const expectedSubjects = 'taxonId' in record ? speciesById : groupsById;
    if (!expectedSubjects.has(subjectId)) {
      diagnostics.push({
        code: subjectsById.has(subjectId) ? 'REFERENCE_KIND_MISMATCH' : 'REFERENCE_MISSING',
        file: scienceDataFilePaths.habitat,
        jsonPath: `$.habitats[${index}].${'taxonId' in record ? 'taxonId' : 'functionalGroupId'}`,
        referencedId: subjectId,
        message: `Habitat record references an unknown or wrong-kind subject ${subjectId}.`,
      });
    }
    addMissingReferences(
      diagnostics,
      record.claimIds,
      claimIds,
      scienceDataFilePaths.habitat,
      `$.habitats[${index}].claimIds`,
      `Habitat record ${subjectId}`,
    );
    validateClaimReferenceOwnership(
      diagnostics,
      record.claimIds,
      claimsById,
      new Set([subjectId]),
      scienceDataFilePaths.habitat,
      `$.habitats[${index}].claimIds`,
      `Habitat record ${subjectId}`,
    );
  });

  data.diet.records.forEach((record, index) => {
    if (!speciesById.has(record.consumerId)) {
      diagnostics.push({
        code: groupsById.has(record.consumerId) ? 'REFERENCE_KIND_MISMATCH' : 'REFERENCE_MISSING',
        file: scienceDataFilePaths.diet,
        jsonPath: `$.records[${index}].consumerId`,
        referencedId: record.consumerId,
        message: `Diet record requires a known species consumer ${record.consumerId}.`,
      });
    }
    addMissingReferences(
      diagnostics,
      record.claimIds,
      claimIds,
      scienceDataFilePaths.diet,
      `$.records[${index}].claimIds`,
      `Diet record ${record.consumerId}`,
    );
    validateClaimReferenceOwnership(
      diagnostics,
      record.claimIds,
      claimsById,
      new Set([record.consumerId]),
      scienceDataFilePaths.diet,
      `$.records[${index}].claimIds`,
      `Diet record ${record.consumerId}`,
    );
  });

  const interactionNodeIds = new Set([...subjectsById.keys(), ...modelNodesById.keys()]);
  for (const [nodeId] of modelNodesById) {
    if (subjectsById.has(nodeId)) {
      diagnostics.push({
        code: 'DUPLICATE_ID',
        file: scienceDataFilePaths.interactions,
        jsonPath: '$.modelNodes',
        referencedId: nodeId,
        message: `Interaction model node ${nodeId} collides with a science subject.`,
      });
    }
  }
  data.interactions.interactions.forEach((interaction, index) => {
    for (const endpoint of ['actorId', 'targetId'] as const) {
      const endpointId = interaction[endpoint];
      if (!interactionNodeIds.has(endpointId)) {
        diagnostics.push({
          code: 'REFERENCE_MISSING',
          file: scienceDataFilePaths.interactions,
          jsonPath: `$.interactions[${index}].${endpoint}`,
          referencedId: endpointId,
          message: `Interaction ${interaction.id} references missing ${endpoint} ${endpointId}.`,
        });
      }
    }
    addMissingReferences(
      diagnostics,
      interaction.claimIds,
      claimIds,
      scienceDataFilePaths.interactions,
      `$.interactions[${index}].claimIds`,
      `Interaction ${interaction.id}`,
    );
    const endpointSubjectIds = new Set(
      [interaction.actorId, interaction.targetId].filter((id) => subjectsById.has(id)),
    );
    validateClaimReferenceOwnership(
      diagnostics,
      interaction.claimIds,
      claimsById,
      endpointSubjectIds,
      scienceDataFilePaths.interactions,
      `$.interactions[${index}].claimIds`,
      `Interaction ${interaction.id}`,
    );
  });

  validatePhaseZeroChironomidBoundary(diagnostics, subjectsById);
  return sortScienceDataDiagnostics(diagnostics);
}
