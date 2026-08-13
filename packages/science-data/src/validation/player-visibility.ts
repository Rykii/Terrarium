import type {
  EvidenceClaim,
  PlayerFactConfidence,
  ScienceDataDocuments,
  ScienceSubject,
} from '../schemas/index.js';
import {
  scienceDataFilePaths,
  sortScienceDataDiagnostics,
  type ScienceDataDiagnostic,
} from './diagnostics.js';

const REQUIRED_HOLD_PROXY_PROHIBITIONS = [
  'LOW_CONFIDENCE_FACT',
  'SCIENTIFIC_NAME',
  'SPECIES_LEVEL_FACT',
] as const;

export interface PlayerScienceProjectionPolicy {
  /** Functional-group subjects allowlisted by the consuming Study/content compiler. */
  readonly allowedHoldFunctionalGroupIds: readonly string[];
}

export interface PlayerScientificFact {
  readonly claimId: string;
  readonly statement: string;
  readonly confidence: PlayerFactConfidence;
  readonly sourceIds: readonly string[];
}

export interface PlayerSpeciesScienceProjection {
  readonly rank: 'species';
  readonly commonNames: Readonly<Record<string, string>>;
  readonly scientificName: string;
  readonly facts: readonly PlayerScientificFact[];
}

export interface PlayerFunctionalGroupScienceProjection {
  readonly rank: 'functional_group';
  readonly publicLabel: string;
  readonly facts: readonly PlayerScientificFact[];
}

export type PlayerScienceSubjectProjection =
  PlayerSpeciesScienceProjection | PlayerFunctionalGroupScienceProjection;

export type PlayerScienceProjectionResult =
  | Readonly<{
      eligible: true;
      projection: PlayerScienceSubjectProjection;
      diagnostics: readonly [];
    }>
  | Readonly<{
      eligible: false;
      diagnostics: readonly ScienceDataDiagnostic[];
    }>;

function findSubject(data: ScienceDataDocuments, subjectId: string): ScienceSubject | undefined {
  return (
    data.taxonomy.taxa.find((subject) => subject.id === subjectId) ??
    data.taxonomy.functionalGroups.find((subject) => subject.id === subjectId)
  );
}

function subjectJsonPath(data: ScienceDataDocuments, subject: ScienceSubject): string {
  if (subject.rank === 'species') {
    return `$.taxa[${data.taxonomy.taxa.findIndex((candidate) => candidate.id === subject.id)}]`;
  }
  return `$.functionalGroups[${data.taxonomy.functionalGroups.findIndex((candidate) => candidate.id === subject.id)}]`;
}

function sortedRecord(record: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(record).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
  );
}

function collectEligibleFacts(
  data: ScienceDataDocuments,
  subject: ScienceSubject,
  jsonPath: string,
): {
  readonly facts: readonly PlayerScientificFact[];
  readonly diagnostics: readonly ScienceDataDiagnostic[];
} {
  const claimsById = new Map(data.claims.claims.map((claim) => [claim.id, claim]));
  const diagnostics: ScienceDataDiagnostic[] = [];
  const facts: PlayerScientificFact[] = [];

  subject.scienceGate.approvedClaimIds.forEach((claimId, index) => {
    const claim: EvidenceClaim | undefined = claimsById.get(claimId);
    const claimPath = `${jsonPath}.scienceGate.approvedClaimIds[${index}]`;
    if (claim === undefined) {
      diagnostics.push({
        code: 'REFERENCE_MISSING',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: claimPath,
        referencedId: claimId,
        message: `Player projection references missing approved claim ${claimId}.`,
      });
      return;
    }

    if (claim.subjectId !== subject.id) {
      diagnostics.push({
        code: 'REFERENCE_KIND_MISMATCH',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: claimPath,
        referencedId: claimId,
        message: `Player projection claim ${claimId} belongs to ${claim.subjectId}.`,
      });
      return;
    }

    if (claim.confidence === 'LOW') {
      diagnostics.push({
        code: 'LOW_CONFIDENCE_PUBLIC_CLAIM',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: claimPath,
        referencedId: claimId,
        message: `Player projection cannot expose LOW-confidence claim ${claimId}.`,
      });
      return;
    }

    if (!claim.playerFactEligible || claim.evidenceLevel !== 'SCIENTIFIC_FACT') {
      diagnostics.push({
        code: 'PLAYER_VISIBILITY_VIOLATION',
        file: scienceDataFilePaths.taxonomy,
        jsonPath: claimPath,
        referencedId: claimId,
        message: `Player projection cannot expose model or blocked claim ${claimId}.`,
      });
      return;
    }

    facts.push({
      claimId: claim.id,
      statement: claim.statement,
      confidence: claim.confidence,
      sourceIds: [...claim.sourceIds].sort(),
    });
  });

  facts.sort((left, right) =>
    left.claimId < right.claimId ? -1 : left.claimId > right.claimId ? 1 : 0,
  );
  return { facts, diagnostics: sortScienceDataDiagnostics(diagnostics) };
}

/**
 * Projects only facts permitted by a recorded Gate decision. This function consumes a decision;
 * it does not perform or replace human scientific review.
 */
export function projectScienceSubjectForPlayer(
  data: ScienceDataDocuments,
  subjectId: string,
  policy: PlayerScienceProjectionPolicy,
): PlayerScienceProjectionResult {
  const subject = findSubject(data, subjectId);
  if (subject === undefined) {
    return {
      eligible: false,
      diagnostics: [
        {
          code: 'REFERENCE_MISSING',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: '$',
          referencedId: subjectId,
          message: `Player projection references missing science subject ${subjectId}.`,
        },
      ],
    };
  }

  const jsonPath = subjectJsonPath(data, subject);
  const gate = subject.scienceGate;
  if (gate.gateStatus === 'REJECTED' || gate.playerVisibility === 'HIDDEN') {
    return {
      eligible: false,
      diagnostics: [
        {
          code: 'GATE_NOT_APPROVED',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${jsonPath}.scienceGate.gateStatus`,
          referencedId: subject.id,
          message: `${subject.id} is not eligible for player projection.`,
        },
      ],
    };
  }

  if (gate.playerVisibility === 'RESEARCHER_ONLY') {
    return {
      eligible: false,
      diagnostics: [
        {
          code: 'PLAYER_VISIBILITY_VIOLATION',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${jsonPath}.scienceGate.playerVisibility`,
          referencedId: subject.id,
          message: `${subject.id} is RESEARCHER_ONLY and cannot enter a player projection.`,
        },
      ],
    };
  }

  if (gate.playerVisibility === 'PUBLIC_SPECIES') {
    if (subject.rank !== 'species' || gate.gateStatus !== 'APPROVED') {
      return {
        eligible: false,
        diagnostics: [
          {
            code: 'PLAYER_VISIBILITY_VIOLATION',
            file: scienceDataFilePaths.taxonomy,
            jsonPath: `${jsonPath}.scienceGate.playerVisibility`,
            referencedId: subject.id,
            message: 'PUBLIC_SPECIES projection requires an APPROVED species subject.',
          },
        ],
      };
    }

    const factResult = collectEligibleFacts(data, subject, jsonPath);
    if (factResult.diagnostics.length > 0) {
      return { eligible: false, diagnostics: factResult.diagnostics };
    }

    return {
      eligible: true,
      projection: {
        rank: 'species',
        commonNames: sortedRecord(subject.commonNames),
        scientificName: subject.acceptedScientificName,
        facts: factResult.facts,
      },
      diagnostics: [],
    };
  }

  if (subject.rank !== 'functional_group') {
    return {
      eligible: false,
      diagnostics: [
        {
          code: 'PLAYER_VISIBILITY_VIOLATION',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${jsonPath}.scienceGate.playerVisibility`,
          referencedId: subject.id,
          message: 'PUBLIC_FUNCTIONAL_GROUP requires a functional-group subject.',
        },
      ],
    };
  }

  if (
    gate.proxyPolicy?.allowedUse !== 'FUNCTIONAL_GROUP_PROXY_ONLY' ||
    (gate.gateStatus === 'HOLD' &&
      REQUIRED_HOLD_PROXY_PROHIBITIONS.some(
        (prohibition) => !gate.proxyPolicy!.prohibitedPresentation.includes(prohibition),
      ))
  ) {
    return {
      eligible: false,
      diagnostics: [
        {
          code: 'HOLD_PROXY_POLICY_MISSING',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${jsonPath}.scienceGate.proxyPolicy`,
          referencedId: subject.id,
          message: `${subject.id} has no complete player-safe functional-group label policy.`,
        },
      ],
    };
  }

  if (gate.gateStatus === 'HOLD' && !policy.allowedHoldFunctionalGroupIds.includes(subject.id)) {
    return {
      eligible: false,
      diagnostics: [
        {
          code: 'PLAYER_VISIBILITY_VIOLATION',
          file: scienceDataFilePaths.taxonomy,
          jsonPath: `${jsonPath}.scienceGate.playerVisibility`,
          referencedId: subject.id,
          message: `${subject.id} is not allowlisted by the consuming content policy.`,
        },
      ],
    };
  }

  const factResult = collectEligibleFacts(data, subject, jsonPath);
  if (factResult.diagnostics.length > 0) {
    return { eligible: false, diagnostics: factResult.diagnostics };
  }

  return {
    eligible: true,
    projection: {
      rank: 'functional_group',
      publicLabel: gate.proxyPolicy.publicLabel,
      facts: factResult.facts,
    },
    diagnostics: [],
  };
}
